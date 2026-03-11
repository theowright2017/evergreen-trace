import { PluginObj, types as t, NodePath } from '@babel/core';

export default function evergreenBabelPlugin(): PluginObj {
  return {
    name: 'evergreen-auto-instrumentation',
    visitor: {
      Program(path) {
        // Ensure evergreen-sdk is imported
        let hasImport = false;
        path.traverse({
          ImportDeclaration(importPath) {
            if (importPath.node.source.value === 'evergreen-sdk') {
              hasImport = true;
            }
          }
        });

        if (!hasImport) {
          const importDecl = t.importDeclaration(
            [t.importSpecifier(t.identifier('evergreen'), t.identifier('evergreen'))],
            t.stringLiteral('evergreen-sdk')
          );
          path.unshiftContainer('body', importDecl);
        }
      },

      Function(path: NodePath<t.Function>) {
        // Check if function is async
        if (!path.node.async) {
          return;
        }

        // Avoid infinite loops by marking nodes we've processed
        if ((path.node as any).__evergreen_visited) {
          return;
        }
        (path.node as any).__evergreen_visited = true;

        // Try to determine name
        let functionName = 'anonymous';
        if (t.isFunctionDeclaration(path.node) && path.node.id) {
          functionName = path.node.id.name;
        } else if (t.isVariableDeclarator(path.parent) && t.isIdentifier(path.parent.id)) {
          functionName = path.parent.id.name;
        } else if (t.isObjectProperty(path.parent) && t.isIdentifier(path.parent.key)) {
          functionName = path.parent.key.name;
        }

        // Get file and line
        const fileOpts = this.file?.opts;
        const filename = fileOpts?.filename || 'unknown';
        const line = path.node.loc?.start.line || 0;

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
          true // async
        );
        (arrowFunc as any).__evergreen_visited = true;

        // Create the call: evergreen.__autoStep(...)
        const callExpr = t.callExpression(
          t.memberExpression(t.identifier('evergreen'), t.identifier('__autoStep')),
          [
            t.stringLiteral(functionName),
            t.objectExpression([
              t.objectProperty(t.identifier('file'), t.stringLiteral(filename)),
              t.objectProperty(t.identifier('line'), t.numericLiteral(line))
            ]),
            arrowFunc
          ]
        );

        // Replace the body
        if (t.isBlockStatement(path.node.body)) {
          path.get('body').replaceWith(
            t.blockStatement([t.returnStatement(callExpr)])
          );
        } else {
          // It was an arrow function with implicit return, e.g. async () => expr
          path.get('body').replaceWith(callExpr);
        }
      }
    }
  };
}
