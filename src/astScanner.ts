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
            const ast = parse(fileContent, { loc: true, range: true, jsx: true });
            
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

                        nodes.push({
                            stepName,
                            location: {
                                file: fileUri,
                                line: node.loc.start.line
                            }
                        });
                    }
                }
            });

            this.registry.set(fileUri, nodes);
        } catch (error) {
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
        const doWalk = (n: any, parentNameContext?: string) => {
            if (!n || typeof n !== 'object') return;
            
            // Try to extract name context from parent if it's an assignment or property
            let currentNameContext = parentNameContext;
            if (n.type === 'VariableDeclarator' && n.id?.type === 'Identifier') {
                currentNameContext = n.id.name;
            } else if (n.type === 'Property' && n.key?.type === 'Identifier') {
                currentNameContext = n.key.name;
            }

            callback(n, currentNameContext);

            for (const key in n) {
                if (key === 'parent') continue;
                const child = n[key];
                if (Array.isArray(child)) {
                    child.forEach(c => doWalk(c, currentNameContext));
                } else if (child && typeof child === 'object') {
                    doWalk(child, currentNameContext);
                }
            }
        };

        doWalk(node);
    }
}
