import {
	SyntaxKind,
	isBinaryExpression,
	isConstructorDeclaration,
	isElementAccessExpression,
	isIdentifier,
	isImportTypeNode,
	isPropertyAccessExpression,
	isVariableDeclaration,
} from "typescript/unstable/ast";
import type {
	ConstructorDeclaration,
	Expression,
	FunctionLikeDeclaration,
	ImportDeclaration,
	ImportSpecifier,
	Node,
	TypeNode,
} from "typescript/unstable/ast";
import type { Diagnostic, Project } from "typescript/unstable/async";

import type {
	DiyAnalyzerNote,
	DiyAnalyzerUnsupported,
	DiyAnalyzerViolation,
} from "../model/types.ts";
import {
	intersectionTypes,
	isFunctionLike,
	literalText,
	locationForOffset,
	nodeName,
	staticName,
} from "./ast-utils.ts";
import {
	capabilitiesParameter,
	isDiyCapabilitiesAnnotation,
	typeReferenceName,
	unwrapExpression,
} from "./capability-types.ts";
import type { AnalyzedSourceFile } from "./native-types.ts";
import { diyImportSources } from "./native-types.ts";

type FunctionFrame = {
	readonly capabilitiesNames: ReadonlySet<string>;
	readonly name: string | null;
};

export function analyzeNativeDiySyntax(
	_project: Project,
	sourceFiles: readonly AnalyzedSourceFile[],
	verbose?: (message: string) => void,
): readonly DiyAnalyzerViolation[] {
	const violations: DiyAnalyzerViolation[] = [];
	for (const [index, sourceFile] of sourceFiles.entries()) {
		if (!sourceFile.reportable) {
			continue;
		}
		verbose?.(`analyzing syntax ${index + 1}/${sourceFiles.length}: ${sourceFile.filePath}`);
		violations.push(...analyzeSourceFileSyntax(sourceFile));
	}
	return violations;
}

export async function collectNativeParseErrors(
	project: Project,
	sourceFiles: readonly AnalyzedSourceFile[],
	verbose?: (message: string) => void,
): Promise<readonly DiyAnalyzerUnsupported[]> {
	const unsupported: DiyAnalyzerUnsupported[] = [];
	for (const [index, sourceFile] of sourceFiles.entries()) {
		if (!sourceFile.reportable) {
			continue;
		}
		verbose?.(`collecting parse errors ${index + 1}/${sourceFiles.length}: ${sourceFile.filePath}`);
		for (const diagnostic of await project.program.getSyntacticDiagnostics(sourceFile.filePath)) {
			unsupported.push(parseError(sourceFile, diagnostic));
		}
	}
	return unsupported;
}

function analyzeSourceFileSyntax(sourceFile: AnalyzedSourceFile): readonly DiyAnalyzerViolation[] {
	const violations: DiyAnalyzerViolation[] = [];
	const functionStack: FunctionFrame[] = [];

	const currentFunctionName = (): string | undefined => {
		const name = functionStack.at(-1)?.name;
		return name == null ? undefined : name;
	};
	const isCapabilitiesReference = (expression: Expression): boolean => {
		const unwrapped = unwrapExpression(expression);
		return (
			isIdentifier(unwrapped) &&
			functionStack.some((frame) => frame.capabilitiesNames.has(unwrapped.text))
		);
	};
	const report = (
		node: Node,
		name: string,
		reason: string,
		notes?: DiyAnalyzerViolation["notes"],
	): void => {
		const location = locationForNode(sourceFile, node);
		const functionName = currentFunctionName();
		violations.push({
			column: location.column,
			filePath: sourceFile.filePath,
			line: location.line,
			name,
			/* c8 ignore next -- rule reports either include notes or omit them intentionally. */
			...(notes == null ? {} : { notes }),
			/* c8 ignore next -- module-level import/export reports do not have a function name. */
			...(functionName == null ? {} : { functionName }),
			reason,
		});
	};

	const visit = (node: Node, parent: Node | null): void => {
		const isFunction = isFunctionLike(node);
		if (isFunction) {
			functionStack.push({
				capabilitiesNames: capabilitiesParameterNames(sourceFile, node),
				name: nativeFunctionName(node, parent),
			});
			checkCapabilitiesParameters(sourceFile, node, report);
		}
		if (isConstructorDeclaration(node)) {
			checkNoConstructorCapabilities(sourceFile, node, report);
		}
		if (node.kind === SyntaxKind.ImportDeclaration) {
			checkNoRenamedDiyImport(node as ImportDeclaration, report);
		}
		checkNoCapabilityServiceAlias(node, isCapabilitiesReference, report);

		node.forEachChild((child) => visit(child, node));
		if (isFunction) {
			functionStack.pop();
		}
	};
	visit(sourceFile.sourceFile, null);
	return violations;
}

function checkCapabilitiesParameters(
	sourceFile: AnalyzedSourceFile,
	node: FunctionLikeDeclaration,
	report: (node: Node, name: string, reason: string, notes?: DiyAnalyzerViolation["notes"]) => void,
): void {
	for (const [index, param] of node.parameters.entries()) {
		const bag = capabilitiesParameter(sourceFile, param);
		if (bag.kind === "invalid-props") {
			report(
				param,
				"invalid capabilities parameter",
				"A props object takes `capabilities` only in a `.tsx` component written as `({ capabilities }: { capabilities: Capabilities<...> })`.",
				[
					{
						kind: "help",
						message:
							"in a `.ts` file take the bag as the first parameter, like `function run(capabilities: Capabilities<AppCapability>)`; in a `.tsx` component destructure `{ capabilities }` and write the `capabilities` property once, inline in the props type, like `PageProps & { capabilities: Capabilities<AppCapability> }`",
					},
				],
			);
			continue;
		}
		const name = staticName(bag.name);
		const typeNode = bag.typeNode;
		const isCapabilitiesName = name === "capabilities" || name === "_capabilities";
		const hasIntersectedDiyCapabilitiesType =
			typeNode != null && hasDiyCapabilitiesIntersection(sourceFile, typeNode);
		const hasDiyCapabilitiesType =
			typeNode != null && isDiyCapabilitiesAnnotation(sourceFile, typeNode);
		const unsupportedAnnotation =
			isCapabilitiesName &&
			typeNode != null &&
			!hasDiyCapabilitiesType &&
			!hasIntersectedDiyCapabilitiesType
				? unsupportedCapabilitiesAnnotation(sourceFile, typeNode)
				: null;

		if (!isCapabilitiesName && !hasDiyCapabilitiesType && !hasIntersectedDiyCapabilitiesType) {
			continue;
		}
		if (hasIntersectedDiyCapabilitiesType) {
			report(
				param,
				"invalid capabilities type",
				"Do not compose capability bags with intersections. Put the capability union inside one `Capabilities<...>` type.",
				[
					{
						kind: "help",
						message: "write `Capabilities<A | B>` instead of `Capabilities<A> & Capabilities<B>`",
					},
				],
			);
		}
		if (!isCapabilitiesName) {
			report(
				param,
				"invalid capabilities parameter",
				"Capabilities parameters must be named `capabilities` or `_capabilities`.",
				[capabilitiesParameterHelp()],
			);
		}
		if (unsupportedAnnotation != null) {
			report(param, "invalid capabilities parameter", unsupportedAnnotation.reason, [
				unsupportedAnnotation.help,
			]);
		}
		if (index !== 0) {
			report(
				param,
				"invalid capabilities parameter",
				"Capabilities parameters must be the first parameter.",
				[capabilitiesParameterHelp()],
			);
		}
		if (node.body == null && hasDiyCapabilitiesType) {
			report(
				param,
				"invalid capabilities parameter",
				"Capabilities parameters require a function body; overload signatures, `declare` functions, and abstract methods cannot be checked.",
				[
					{
						kind: "help",
						message:
							"declare `Capabilities<...>` only on a function with a body: use one implementation signature instead of overloads, and take capabilities in concrete methods instead of abstract ones",
					},
				],
			);
		}
	}
}

// Names the unsupported annotation form so the fix is obvious. See ADR 0008.
function unsupportedCapabilitiesAnnotation(
	sourceFile: AnalyzedSourceFile,
	typeNode: TypeNode,
): { readonly help: DiyAnalyzerNote; readonly reason: string } {
	const why = "capability requirements must be readable at the declaration";
	const help: DiyAnalyzerNote = {
		kind: "help",
		message:
			"write `Capabilities<...>` directly, with `Capabilities` imported from `@beff/diy`, or declare a non-generic alias at the top level of this file, like `type AppCaps = Capabilities<AppCapability>`",
	};
	if (isImportTypeNode(typeNode)) {
		return {
			help,
			reason: `Inline \`import(...)\` types are not supported as capabilities annotations: ${why}.`,
		};
	}
	const name = typeReferenceName(typeNode);
	const alias = name == null ? undefined : sourceFile.unsupportedTypeAliases.get(name);
	const imported = name == null ? undefined : sourceFile.imports.get(name);
	if (alias === "generic") {
		return {
			help,
			reason: `Generic type alias \`${name}\` is not supported as a capabilities annotation: ${why}, not passed through type parameters.`,
		};
	}
	if (alias === "nested") {
		return {
			help,
			reason: `Type alias \`${name}\` is not declared at the top level of this file. Aliases declared inside functions, blocks, or namespaces are not supported as capabilities annotations: ${why}.`,
		};
	}
	if (imported != null && !diyImportSources.has(imported.source)) {
		return {
			help,
			reason: `\`${name}\` is imported from "${imported.source}". Types imported from other modules, including aliases and re-exports of \`Capabilities\`, are not supported as capabilities annotations: ${why}.`,
		};
	}
	return {
		help: capabilitiesParameterHelp(),
		reason:
			"`capabilities` parameters with a type annotation must use `Capabilities<...>` imported from `@beff/diy`, written directly or through a non-generic type alias declared at the top level of the same file.",
	};
}

function checkNoConstructorCapabilities(
	sourceFile: AnalyzedSourceFile,
	node: ConstructorDeclaration,
	report: (node: Node, name: string, reason: string, notes?: DiyAnalyzerViolation["notes"]) => void,
): void {
	for (const param of node.parameters) {
		const name = staticName(param.name);
		const isCapabilitiesParameter =
			name === "capabilities" ||
			name === "_capabilities" ||
			(param.type != null &&
				(isDiyCapabilitiesAnnotation(sourceFile, param.type) ||
					hasDiyCapabilitiesIntersection(sourceFile, param.type)));
		if (!isCapabilitiesParameter) {
			continue;
		}
		report(
			param,
			"invalid capabilities parameter",
			"Constructors cannot take `Capabilities`. A constructor would store the capabilities bag on the object, which hides which services each method uses, and constructors cannot be async.",
			[
				{
					kind: "help",
					message:
						"use a function instead, e.g. `async function createService(capabilities: Capabilities<AppCapability>)`, and pass `capabilities` to each function that needs services",
				},
			],
		);
	}
}

function capabilitiesParameterNames(
	sourceFile: AnalyzedSourceFile,
	node: FunctionLikeDeclaration,
): ReadonlySet<string> {
	const names = new Set<string>();
	for (const param of node.parameters) {
		const bag = capabilitiesParameter(sourceFile, param);
		const name = bag.kind === "invalid-props" ? null : staticName(bag.name);
		if (name === "capabilities" || name === "_capabilities") {
			names.add(name);
		}
	}
	return names;
}

function checkNoCapabilityServiceAlias(
	node: Node,
	isCapabilitiesReference: (expression: Expression) => boolean,
	report: (node: Node, name: string, reason: string, notes?: DiyAnalyzerViolation["notes"]) => void,
): void {
	let target: Node;
	let value: Expression;
	if (isVariableDeclaration(node) && node.initializer != null) {
		target = node.name;
		value = unwrapExpression(node.initializer);
	} else if (isBinaryExpression(node) && node.operatorToken.kind === SyntaxKind.EqualsToken) {
		target = node.left;
		value = unwrapExpression(node.right);
	} else {
		return;
	}
	const isServiceRead =
		(isPropertyAccessExpression(value) || isElementAccessExpression(value)) &&
		isCapabilitiesReference(value.expression);
	const isAlias =
		(isIdentifier(target) && isServiceRead) ||
		((target.kind === SyntaxKind.ObjectBindingPattern ||
			target.kind === SyntaxKind.ObjectLiteralExpression) &&
			isCapabilitiesReference(value));
	if (!isAlias) {
		return;
	}
	report(
		target,
		"capability service alias",
		"Do not alias or destructure capability services; read each service from `capabilities` where it is used.",
		[
			{
				kind: "help",
				message:
					"remove the alias and read the service inline at each use, like `capabilities.clock.now()`",
			},
		],
	);
}

function hasDiyCapabilitiesIntersection(
	sourceFile: AnalyzedSourceFile,
	typeNode: TypeNode,
): boolean {
	if (typeNode.kind !== SyntaxKind.IntersectionType) {
		return false;
	}
	return intersectionTypes(typeNode).some((member) =>
		isDiyCapabilitiesAnnotation(sourceFile, member),
	);
}

function checkNoRenamedDiyImport(
	node: ImportDeclaration,
	report: (node: Node, name: string, reason: string, notes?: DiyAnalyzerViolation["notes"]) => void,
): void {
	const source = literalText(node.moduleSpecifier);
	if (source == null || !diyImportSources.has(source)) {
		return;
	}

	const reportRenamedDiyImport = (specifier: Node): void => {
		report(
			specifier,
			"renamed diy import",
			"Do not rename imports from @beff/diy; import exported names directly.",
			[
				{
					kind: "help",
					message: 'use `import type { Capabilities, Capability } from "@beff/diy"`',
				},
			],
		);
	};

	const clause = node.importClause;
	if (clause?.name != null) {
		reportRenamedDiyImport(clause.name);
	}
	const namedBindings = clause?.namedBindings;
	if (namedBindings == null) {
		return;
	}
	if (namedBindings.kind === SyntaxKind.NamespaceImport) {
		reportRenamedDiyImport(namedBindings);
		return;
	}
	/* c8 ignore next -- named bindings are either namespace imports or named imports. */
	if (namedBindings.kind !== SyntaxKind.NamedImports) {
		return;
	}
	for (const specifier of namedBindings.elements) {
		if (isRenamedImportSpecifier(specifier)) {
			reportRenamedDiyImport(specifier);
		}
	}
}

function isRenamedImportSpecifier(specifier: ImportSpecifier): boolean {
	const importedName =
		specifier.propertyName == null ? specifier.name.text : staticName(specifier.propertyName);
	return importedName != null && importedName !== specifier.name.text;
}

function nativeFunctionName(node: FunctionLikeDeclaration, parent: Node | null): string | null {
	const named = nodeName(node);
	if (named != null) {
		return named;
	}
	if (parent?.kind === SyntaxKind.VariableDeclaration) {
		return nodeName(parent);
	}
	if (parent?.kind === SyntaxKind.PropertyAssignment) {
		return nodeName(parent);
	}
	return null;
}

function locationForNode(
	sourceFile: AnalyzedSourceFile,
	node: Node,
): { readonly column: number; readonly line: number } {
	return locationForOffset(sourceFile.lineStarts(), node.getStart());
}

function parseError(
	sourceFile: AnalyzedSourceFile,
	diagnostic: Diagnostic,
): DiyAnalyzerUnsupported {
	const location = locationForOffset(sourceFile.lineStarts(), diagnostic.pos);
	return {
		column: location.column,
		filePath: sourceFile.filePath,
		line: location.line,
		reason: diagnosticMessage(diagnostic),
	};
}

function diagnosticMessage(diagnostic: Diagnostic): string {
	const chain = diagnostic.messageChain ?? [];
	return [diagnostic.text, ...chain.map(diagnosticMessage)].join(" ");
}

function capabilitiesParameterHelp(): DiyAnalyzerNote {
	return {
		kind: "help",
		message:
			"write the signature as `function run(capabilities: Capabilities<AppCapability>, ...)`",
	};
}
