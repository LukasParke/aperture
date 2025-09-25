import { Diagnostic, DiagnosticSeverity, TextDocument, Range, Position } from 'vscode-languageserver';
import { OpenApiVersion } from '../version';
import { RefGraph } from '../refGraph';
import { RangeMapper } from '../rangeMapper';

export interface Rule {
    name: string;
    description: string;
    validate: (data: any, version: OpenApiVersion | null, document: TextDocument, rangeMapper: RangeMapper) => Diagnostic[];
}

export class CustomRuleEngine {
    private rules: Rule[] = [];

    constructor() {
        this.initializeRules();
    }

    private initializeRules(): void {
        // Add initial rules
        this.rules.push(
            new RootInfoRule(),
            new SchemaNamingRule(),
            new OperationIdRule(),
            new PathParameterRule()
        );
    }

    async validate(document: TextDocument, data: any, version: OpenApiVersion | null): Promise<Diagnostic[]> {
        const diagnostics: Diagnostic[] = [];
        const rangeMapper = new RangeMapper(document);

        for (const rule of this.rules) {
            try {
                const ruleDiagnostics = rule.validate(data, version, document, rangeMapper);
                diagnostics.push(...ruleDiagnostics);
            } catch (e) {
                console.error(`Rule ${rule.name} failed:`, e);
            }
        }

        return diagnostics;
    }

    async validateRefs(graph: RefGraph): Promise<Diagnostic[]> {
        const diagnostics: Diagnostic[] = [];

        // Add rules for cross-document validation
        for (const [uri, data] of graph.docs) {
            // For now, just validate each document individually
            // In the future, we could add cross-document rules
            try {
                // This would need a TextDocument object, which we don't have for refs
                // For now, skip ref validation
            } catch (e) {
                console.error(`Ref validation failed for ${uri}:`, e);
            }
        }

        return diagnostics;
    }
}

// Individual rule implementations
class RootInfoRule implements Rule {
    name = 'root-info';
    description = 'Root object must contain info section';

    validate(data: any, version: OpenApiVersion | null, document: TextDocument, rangeMapper: RangeMapper): Diagnostic[] {
        if (!data || typeof data !== 'object') {
            return [];
        }

        if (!data.info) {
            const range = rangeMapper.getRangeForPointer('/') || rangeMapper.getSafeRange();
            return [{
                severity: DiagnosticSeverity.Error,
                message: 'OpenAPI document must contain an "info" section',
                range,
                source: 'Aperture'
            }];
        }

        return [];
    }
}

class SchemaNamingRule implements Rule {
    name = 'schema-naming';
    description = 'Schema names should be PascalCase';

    validate(data: any, version: OpenApiVersion | null, document: TextDocument, rangeMapper: RangeMapper): Diagnostic[] {
        if (!data || typeof data !== 'object') {
            return [];
        }

        const diagnostics: Diagnostic[] = [];

        // Check components.schemas
        if (data.components?.schemas && typeof data.components.schemas === 'object') {
            for (const [name, schema] of Object.entries(data.components.schemas)) {
                if (!this.isPascalCase(name)) {
                    const range = rangeMapper.getRangeForPointer(`/components/schemas/${name}`) || rangeMapper.getSafeRange();
                    diagnostics.push({
                        severity: DiagnosticSeverity.Warning,
                        message: `Schema name "${name}" should be PascalCase`,
                        range,
                        source: 'Aperture'
                    });
                }
            }
        }

        return diagnostics;
    }

    private isPascalCase(str: string): boolean {
        return /^[A-Z][a-zA-Z0-9]*$/.test(str);
    }
}

class OperationIdRule implements Rule {
    name = 'operation-id';
    description = 'Operations should have unique operationId';

    validate(data: any, version: OpenApiVersion | null, document: TextDocument, rangeMapper: RangeMapper): Diagnostic[] {
        if (!data || typeof data !== 'object') {
            return [];
        }

        const diagnostics: Diagnostic[] = [];
        const operationIds = new Set<string>();

        // Check paths for operations
        if (data.paths && typeof data.paths === 'object') {
            for (const [path, pathItem] of Object.entries(data.paths)) {
                if (pathItem && typeof pathItem === 'object') {
                    const operations = ['get', 'post', 'put', 'delete', 'patch', 'head', 'options', 'trace'];
                    
                    for (const operation of operations) {
                        const op = (pathItem as any)[operation];
                        if (op && typeof op === 'object' && op.operationId) {
                            if (operationIds.has(op.operationId)) {
                                const range = rangeMapper.getRangeForPointer(`/paths/${path}/${operation}/operationId`) || rangeMapper.getSafeRange();
                                diagnostics.push({
                                    severity: DiagnosticSeverity.Warning,
                                    message: `Duplicate operationId: "${op.operationId}"`,
                                    range,
                                    source: 'Aperture'
                                });
                            } else {
                                operationIds.add(op.operationId);
                            }
                        }
                    }
                }
            }
        }

        return diagnostics;
    }
}

class PathParameterRule implements Rule {
    name = 'path-parameter';
    description = 'Path parameters must be declared in the path';

    validate(data: any, version: OpenApiVersion | null, document: TextDocument, rangeMapper: RangeMapper): Diagnostic[] {
        if (!data || typeof data !== 'object') {
            return [];
        }

        const diagnostics: Diagnostic[] = [];

        // Check paths for parameter consistency
        if (data.paths && typeof data.paths === 'object') {
            for (const [path, pathItem] of Object.entries(data.paths)) {
                if (pathItem && typeof pathItem === 'object') {
                    const pathParams = this.extractPathParameters(path);
                    const declaredParams = this.extractDeclaredParameters(pathItem as any);
                    
                    for (const param of pathParams) {
                        if (!declaredParams.includes(param)) {
                            const range = rangeMapper.getRangeForPointer(`/paths/${path}`) || rangeMapper.getSafeRange();
                            diagnostics.push({
                                severity: DiagnosticSeverity.Warning,
                                message: `Path parameter "{${param}}" is not declared in parameters`,
                                range,
                                source: 'Aperture'
                            });
                        }
                    }
                }
            }
        }

        return diagnostics;
    }

    private extractPathParameters(path: string): string[] {
        const matches = path.match(/\{([^}]+)\}/g);
        return matches ? matches.map(m => m.slice(1, -1)) : [];
    }

    private extractDeclaredParameters(pathItem: any): string[] {
        const params: string[] = [];
        
        if (pathItem.parameters && Array.isArray(pathItem.parameters)) {
            for (const param of pathItem.parameters) {
                if (param && typeof param === 'object' && param.name) {
                    params.push(param.name);
                }
            }
        }
        
        return params;
    }
}
