import { TextDocument, Position, Range } from 'vscode-languageserver';

export interface VisitorContext {
    document: TextDocument;
    path: string[];
    data: any;
}

export abstract class ASTVisitor {
    abstract visit(data: any, context: VisitorContext): void;
    
    protected createRange(document: TextDocument, path: string[]): Range {
        // For now, return a safe range at the top of the document
        // In Phase 8, this will be enhanced with proper pointer-to-range mapping
        return {
            start: Position.create(0, 0),
            end: Position.create(0, 1)
        };
    }
}

export class SchemaVisitor extends ASTVisitor {
    private schemas: Array<{ name: string; path: string[]; data: any }> = [];

    visit(data: any, context: VisitorContext): void {
        if (data && typeof data === 'object') {
            if (Array.isArray(data)) {
                data.forEach((item, index) => {
                    this.visit(item, {
                        ...context,
                        path: [...context.path, index.toString()]
                    });
                });
            } else {
                for (const [key, value] of Object.entries(data)) {
                    if (key === 'schemas' && value && typeof value === 'object') {
                        // Found a schemas section
                        for (const [schemaName, schemaData] of Object.entries(value)) {
                            this.schemas.push({
                                name: schemaName,
                                path: [...context.path, key, schemaName],
                                data: schemaData
                            });
                        }
                    } else {
                        this.visit(value, {
                            ...context,
                            path: [...context.path, key]
                        });
                    }
                }
            }
        }
    }

    getSchemas(): Array<{ name: string; path: string[]; data: any }> {
        return this.schemas;
    }
}

export class OperationVisitor extends ASTVisitor {
    private operations: Array<{ method: string; path: string; operationId?: string; data: any }> = [];

    visit(data: any, context: VisitorContext): void {
        if (data && typeof data === 'object') {
            if (Array.isArray(data)) {
                data.forEach((item, index) => {
                    this.visit(item, {
                        ...context,
                        path: [...context.path, index.toString()]
                    });
                });
            } else {
                for (const [key, value] of Object.entries(data)) {
                    if (key === 'paths' && value && typeof value === 'object') {
                        // Found paths section
                        for (const [pathKey, pathItem] of Object.entries(value)) {
                            if (pathItem && typeof pathItem === 'object') {
                                const httpMethods = ['get', 'post', 'put', 'delete', 'patch', 'head', 'options', 'trace'];
                                
                                for (const method of httpMethods) {
                                    const operation = (pathItem as any)[method];
                                    if (operation && typeof operation === 'object') {
                                        this.operations.push({
                                            method,
                                            path: pathKey,
                                            operationId: operation.operationId,
                                            data: operation
                                        });
                                    }
                                }
                            }
                        }
                    } else {
                        this.visit(value, {
                            ...context,
                            path: [...context.path, key]
                        });
                    }
                }
            }
        }
    }

    getOperations(): Array<{ method: string; path: string; operationId?: string; data: any }> {
        return this.operations;
    }
}

export class ParameterVisitor extends ASTVisitor {
    private parameters: Array<{ name: string; in: string; path: string[]; data: any }> = [];

    visit(data: any, context: VisitorContext): void {
        if (data && typeof data === 'object') {
            if (Array.isArray(data)) {
                data.forEach((item, index) => {
                    this.visit(item, {
                        ...context,
                        path: [...context.path, index.toString()]
                    });
                });
            } else {
                for (const [key, value] of Object.entries(data)) {
                    if (key === 'parameters' && Array.isArray(value)) {
                        // Found a parameters array
                        value.forEach((param, index) => {
                            if (param && typeof param === 'object' && param.name && param.in) {
                                this.parameters.push({
                                    name: param.name,
                                    in: param.in,
                                    path: [...context.path, key, index.toString()],
                                    data: param
                                });
                            }
                        });
                    } else {
                        this.visit(value, {
                            ...context,
                            path: [...context.path, key]
                        });
                    }
                }
            }
        }
    }

    getParameters(): Array<{ name: string; in: string; path: string[]; data: any }> {
        return this.parameters;
    }
}
