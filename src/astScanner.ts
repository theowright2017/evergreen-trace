import { parse, TSESTree } from '@typescript-eslint/typescript-estree';

export interface GhostNode {
    stepName: string;
    location: {
        file: string;
        line: number;
    };
}

export class AstScanner {
    private registry: Map<string, GhostNode[]> = new Map();

    public scanFile(fileUri: string, fileContent: string): GhostNode[] {
        const nodes: GhostNode[] = [];
        try {
            // Added sourceType: 'module' to properly parse 'export' statements 
            // otherwise typescript-estree defaults to 'script' which errors on 'export'
            const ast = parse(fileContent, { 
                loc: true, 
                range: true, 
                jsx: true, 
                sourceType: 'module' 
            });
            
            // Temporary debugging to terminal when parsing demo.js
            if (fileUri.includes('demo.js')) {
                console.log("AST SCANNER PARSING:", fileUri);
            }

            this.walk(ast, (node, nameContext) => {
                if (
                    node.type === 'FunctionDeclaration' ||
                    node.type === 'ArrowFunctionExpression' ||
                    node.type === 'FunctionExpression'
                ) {
                    if (node.async) {
                        let stepName = 'anonymous';
                        if (node.type === 'FunctionDeclaration' && node.id?.name) {
                            stepName = node.id.name;
                        } else if (nameContext) {
                            stepName = nameContext;
                        }

                        // Also check ExportNamedDeclaration which might have an id we can use directly if it's somehow missed by our walk context
                        if (stepName === 'anonymous' && (node as any).parent?.type === 'ExportNamedDeclaration') {
                            const declaration = (node as any).parent.declaration;
                            if (declaration?.id?.name) {
                                stepName = declaration.id.name;
                            }
                        }

                        // Prevent duplicate nodes if we hit the same function twice during walk
                        const isDuplicate = nodes.some(n => n.stepName === stepName && n.location.line === node.loc.start.line);
                        
                        if (!isDuplicate) {
                            if (fileUri.includes('demo.js')) {
                                console.log("AST SCANNER FOUND NODE:", stepName, "in file:", fileUri);
                            }
                            nodes.push({
                                stepName,
                                location: {
                                    file: fileUri,
                                    line: node.loc.start.line
                                }
                            });
                        }
                    }
                }
            });

            this.registry.set(fileUri, nodes);
        } catch (error) {
            if (fileUri.includes('demo.js')) {
                console.error(`AST SCANNER FAILED TO PARSE ${fileUri}:`, error);
            }
            // Silently ignore parsing failures
        }
        return nodes;
    }

    public getAllGhostNodes(): GhostNode[] {
        const allNodes: GhostNode[] = [];
        for (const nodes of this.registry.values()) {
            allNodes.push(...nodes);
        }
        return allNodes;
    }

    private walk(node: TSESTree.Node, callback: (node: TSESTree.Node, nameContext?: string) => void) {
        const doWalk = (n: any, parent: any, parentNameContext?: string) => {
            if (!n || typeof n !== 'object') return;
            
            // Add parent reference for easier querying later
            if (!n.parent) {
                Object.defineProperty(n, 'parent', { value: parent, enumerable: false });
            }

            // Try to extract name context from parent if it's an assignment or property
            let currentNameContext = parentNameContext;
            if (n.type === 'VariableDeclarator' && n.id?.type === 'Identifier') {
                currentNameContext = n.id.name;
            } else if (n.type === 'Property' && n.key?.type === 'Identifier') {
                currentNameContext = n.key.name;
            } else if (n.type === 'ExportNamedDeclaration' && n.declaration?.id?.name) {
                currentNameContext = n.declaration.id.name;
            }

            callback(n, currentNameContext);

            for (const key in n) {
                if (key === 'parent') continue;
                const child = n[key];
                if (Array.isArray(child)) {
                    child.forEach(c => doWalk(c, n, currentNameContext));
                } else if (child && typeof child === 'object') {
                    doWalk(child, n, currentNameContext);
                }
            }
        };

        doWalk(node, null);
    }
}
