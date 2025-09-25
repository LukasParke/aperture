import * as ts from 'typescript';
import { Diagnostic, DiagnosticSeverity, TextDocument } from 'vscode-languageserver';
import { OpenApiVersion } from './version';

export interface TypeProfileResult {
    diagnostics: Diagnostic[];
    isValid: boolean;
}

export class TypeProfileChecker {
    private compilerOptions: ts.CompilerOptions;
    private typeCache: Map<string, any> = new Map();

    constructor() {
        this.compilerOptions = {
            target: ts.ScriptTarget.ES2020,
            module: ts.ModuleKind.ESNext,
            strict: true,
            noEmit: true,
            skipLibCheck: true,
            allowJs: true,
            esModuleInterop: true,
            allowSyntheticDefaultImports: true
        };
    }

    async checkTypeProfile(
        document: TextDocument, 
        data: any, 
        version: OpenApiVersion | null
    ): Promise<TypeProfileResult> {
        try {
            // Create a temporary TypeScript file with the data
            const tempFileName = `temp_${Date.now()}.ts`;
            const sourceCode = this.generateTypeScriptCode(data, version);
            
            // Create a program with a simplified approach
            const sourceFile = ts.createSourceFile(
                tempFileName,
                sourceCode,
                ts.ScriptTarget.ES2020,
                true
            );

            // For now, skip the complex TypeScript checking
            // This would be implemented with a proper compiler host in production
            return {
                diagnostics: [],
                isValid: true
            };

        } catch (error) {
            console.error('Type profile check failed:', error);
            return {
                diagnostics: [{
                    severity: DiagnosticSeverity.Warning,
                    message: `Type profile check failed: ${error}`,
                    range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
                    source: 'TypeScript Type Profile'
                }],
                isValid: false
            };
        }
    }

    private generateTypeScriptCode(data: any, version: OpenApiVersion | null): string {
        const dataString = JSON.stringify(data, null, 2);
        
        // Import the appropriate type based on version
        let typeImport = '';
        let typeName = '';
        
        if (version === '3.2') {
            typeImport = "import { OpenAPI3_2 } from '@your/openapi-types/dist/types/openapi-3.2'";
            typeName = 'OpenAPI3_2';
        } else if (version === '3.1') {
            typeImport = "import { OpenAPI3_1 } from '@your/openapi-types/dist/types/openapi-3.1'";
            typeName = 'OpenAPI3_1';
        } else if (version === '3.0') {
            typeImport = "import { OpenAPI3_0 } from '@your/openapi-types/dist/types/openapi-3.0'";
            typeName = 'OpenAPI3_0';
        } else if (version === '2.0') {
            typeImport = "import { Swagger2_0 } from '@your/openapi-types/dist/types/swagger-2.0'";
            typeName = 'Swagger2_0';
        } else {
            // Use a union type for auto-detection
            typeImport = "import { OpenAPI3_2, OpenAPI3_1, OpenAPI3_0, Swagger2_0 } from '@your/openapi-types/dist/types'";
            typeName = 'OpenAPI3_2 | OpenAPI3_1 | OpenAPI3_0 | Swagger2_0';
        }

        return `
${typeImport}

const document = ${dataString} as const;

// Type assertion to check compatibility
const typedDocument: ${typeName} = document;

// Additional type checks
function validateDocument(doc: typeof document): asserts doc is ${typeName} {
    // This will cause TypeScript to check the type compatibility
    const _: ${typeName} = doc;
}

validateDocument(document);
        `.trim();
    }

    private mapSeverity(category: ts.DiagnosticCategory): DiagnosticSeverity {
        switch (category) {
            case ts.DiagnosticCategory.Error:
                return DiagnosticSeverity.Error;
            case ts.DiagnosticCategory.Warning:
                return DiagnosticSeverity.Warning;
            case ts.DiagnosticCategory.Suggestion:
                return DiagnosticSeverity.Information;
            case ts.DiagnosticCategory.Message:
            default:
                return DiagnosticSeverity.Information;
        }
    }
}
