import { PluginObj, types as t, NodePath } from "@babel/core";

export default function evergreenBabelPlugin(): PluginObj {
  return {
    name: "evergreen-auto-instrumentation",
    visitor: {
      Program(path) {
        // Ensure evergreen-sdk is imported
        let hasImport = false;
        path.traverse({
          ImportDeclaration(importPath) {
            if (importPath.node.source.value === "evergreen-sdk") {
              hasImport = true;
            }
          },
        });

        if (!hasImport) {
          const importDecl = t.importDeclaration(
            [
              t.importSpecifier(
                t.identifier("evergreen"),
                t.identifier("evergreen"),
              ),
            ],
            t.stringLiteral("evergreen-sdk"),
          );
          path.unshiftContainer("body", importDecl);
        }
      },

      Function(path: NodePath<t.Function>) {
        // Avoid infinite loops by marking nodes we've processed
        if ((path.node as any).__evergreen_visited) {
          return;
        }
        (path.node as any).__evergreen_visited = true;

        // Mark sync functions so the UI can distinguish them later
        if (!path.node.async) {
          (path.node as any).__not_async = true;
        }

        // Try to determine name
        let functionName = "anonymous";
        if (t.isFunctionDeclaration(path.node) && path.node.id) {
          functionName = path.node.id.name;
        } else if (
          t.isVariableDeclarator(path.parent) &&
          t.isIdentifier(path.parent.id)
        ) {
          functionName = path.parent.id.name;
        } else if (
          t.isObjectProperty(path.parent) &&
          t.isIdentifier(path.parent.key)
        ) {
          functionName = path.parent.key.name;
        }

        // Get file and location in the original source
        const fileOpts = this.file?.opts;
        const filename = fileOpts?.filename || "unknown";
        const line = path.node.loc?.start.line || 0;
        const column = path.node.loc?.start.column || 0;

        // Extract all function calls made inside this function's body
        const childCalls: string[] = [];
        const apiCalls: { callee: string; arg0?: string }[] = [];
        const builtinIgnore = new Set([
          "setTimeout",
          "setInterval",
          "clearTimeout",
          "clearInterval",
          "Promise",
          "console",
        ]);

        path.traverse({
          CallExpression(callPath) {
            if (t.isIdentifier(callPath.node.callee)) {
              const calleeName = callPath.node.callee.name;
              if (!builtinIgnore.has(calleeName)) {
                childCalls.push(calleeName);
                // Heuristic: treat known HTTP-ish call sites as API calls
                const lowered = calleeName.toLowerCase();
                if (
                  ["fetch", "get", "post", "put", "patch", "delete"].includes(
                    lowered,
                  )
                ) {
                  let firstArg: string | undefined;
                  if (callPath.node.arguments.length > 0) {
                    const arg0 = callPath.node.arguments[0];
                    if (t.isStringLiteral(arg0)) {
                      firstArg = arg0.value;
                    }
                  }
                  apiCalls.push({ callee: calleeName, arg0: firstArg });
                }
              }
            }
          },
        });

        // Deduplicate child calls
        const uniqueChildCalls = [...new Set(childCalls)];

        // Create the wrapped body: return evergreen.__autoStep(name, { file, line }, async () => { ... })
        let innerBody: t.BlockStatement | t.Expression;
        if (t.isBlockStatement(path.node.body)) {
          innerBody = path.node.body;
        } else {
          innerBody = path.node.body;
        }

        const arrowFunc = t.arrowFunctionExpression(
          [], // No params for the inner wrapper
          innerBody,
          true, // async
        );
        (arrowFunc as any).__evergreen_visited = true;

        // Create the children array AST node
        const childrenArrayNode = t.arrayExpression(
          uniqueChildCalls.map((name) => t.stringLiteral(name)),
        );

        // Create apiCalls array AST node (if any)
        const apiCallsArrayNode = t.arrayExpression(
          apiCalls.map((info) =>
            t.objectExpression([
              t.objectProperty(
                t.identifier("callee"),
                t.stringLiteral(info.callee),
              ),
              ...(info.arg0
                ? [
                    t.objectProperty(
                      t.identifier("arg0"),
                      t.stringLiteral(info.arg0),
                    ),
                  ]
                : []),
            ]),
          ),
        );

        // Create an input snapshot from the function's parameters so the UI can show data flow.
        const inputProps: t.ObjectProperty[] = [];
        path.node.params.forEach((param) => {
          if (t.isIdentifier(param)) {
            inputProps.push(
              t.objectProperty(
                t.identifier(param.name),
                t.identifier(param.name),
                false,
                true,
              ),
            );
          } else if (
            t.isAssignmentPattern(param) &&
            t.isIdentifier(param.left)
          ) {
            inputProps.push(
              t.objectProperty(
                t.identifier(param.left.name),
                t.identifier(param.left.name),
                false,
                true,
              ),
            );
          }
          // For now we skip complex patterns (destructuring, rest) to keep it simple.
        });
        const inputObjectNode = t.objectExpression(inputProps);

        // Create the call: evergreen.__autoStep(name, location, fn, { input: { ...args }, children: [...], apiCalls: [...], __not_async: true/false })
        const callExpr = t.callExpression(
          t.memberExpression(
            t.identifier("evergreen"),
            t.identifier("__autoStep"),
          ),
          [
            t.stringLiteral(functionName),
            t.objectExpression([
              t.objectProperty(t.identifier("file"), t.stringLiteral(filename)),
              t.objectProperty(t.identifier("line"), t.numericLiteral(line)),
              t.objectProperty(
                t.identifier("column"),
                t.numericLiteral(column),
              ),
            ]),
            arrowFunc,
            t.objectExpression([
              t.objectProperty(t.identifier("input"), inputObjectNode),
              t.objectProperty(t.identifier("children"), childrenArrayNode),
              t.objectProperty(t.identifier("apiCalls"), apiCallsArrayNode),
              t.objectProperty(
                t.identifier("__not_async"),
                t.booleanLiteral(!path.node.async),
              ),
            ]),
          ],
        );

        // Replace the body
        if (t.isBlockStatement(path.node.body)) {
          path
            .get("body")
            .replaceWith(t.blockStatement([t.returnStatement(callExpr)]));
        } else {
          // It was an arrow function with implicit return, e.g. async () => expr
          path.get("body").replaceWith(callExpr);
        }
      },
    },
  };
}
