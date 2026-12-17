import { SyntaxKind } from "typescript/unstable/ast";
import type { FunctionLikeDeclaration, Node } from "typescript/unstable/ast";
import type { Project } from "typescript/unstable/async";

import { compareStrings } from "../shared/compare.ts";
import {
	childNodes,
	isFunctionLike,
	locationForOffset,
	nodeKey,
	nodeName,
	ownerNameForChild,
	staticName,
} from "./ast-utils.ts";
import {
	capabilitiesParameter,
	capabilityIds,
	declaredParameterType,
	isDiyCapabilitiesAnnotation,
	isNeverCapabilitiesType,
	isOpaqueCapabilitiesType,
	isOpenCapabilityBagType,
} from "./capability-types.ts";
import type {
	AnalyzedCapabilityFunction,
	AnalyzedSourceFile,
	UnsupportedAnalysisReason,
} from "./native-types.ts";
import { recordDeadCodeMetric } from "./timing.ts";
import { locationForNode, scanFunctionBody } from "./usage-scanner.ts";

export async function collectAnalyzedCapabilityFunctions(
	project: Project,
	sourceFiles: readonly AnalyzedSourceFile[],
	verbose?: (message: string) => void,
): Promise<readonly AnalyzedCapabilityFunction[]> {
	const functions: AnalyzedCapabilityFunction[] = [];
	for (const [index, sourceFile] of sourceFiles.entries()) {
		verbose?.(
			`collecting capability functions ${index + 1}/${sourceFiles.length}: ${sourceFile.filePath}`,
		);
		await collectFunctionsFromSourceFile(project, sourceFile, functions);
	}
	recordDeadCodeMetric("source files", sourceFiles.length);
	recordDeadCodeMetric("analyzed capability functions", functions.length);
	for (const [index, analyzedFunction] of functions.entries()) {
		verbose?.(
			`scanning function ${index + 1}/${functions.length}: ${analyzedFunction.filePath}:${analyzedFunction.line}:${analyzedFunction.column} ${analyzedFunction.name}`,
		);
		await scanFunctionBody(project, analyzedFunction);
	}
	return functions.sort(compareAnalyzedCapabilityFunctions);
}

async function collectFunctionsFromSourceFile(
	project: Project,
	sourceFile: AnalyzedSourceFile,
	functions: AnalyzedCapabilityFunction[],
): Promise<void> {
	const namespaceStack: string[] = [];
	const visit = async (node: Node, ownerName: string | null): Promise<void> => {
		if (node.kind === SyntaxKind.ModuleDeclaration) {
			const name = nodeName(node);
			/* c8 ignore next -- parsed namespace declarations have a static name. */
			if (name != null) {
				namespaceStack.push(name);
				for (const child of childNodes(node)) {
					await visit(child, ownerName);
				}
				namespaceStack.pop();
				return;
			}
		}
		const nextOwnerName = ownerNameForChild(node, ownerName);
		if (isFunctionLike(node)) {
			const analyzedFunction = await readAnalyzedCapabilityFunction(
				project,
				sourceFile,
				node,
				nextOwnerName,
				namespaceStack,
			);
			if (analyzedFunction != null) {
				functions.push(analyzedFunction);
			}
		}
		for (const child of childNodes(node)) {
			await visit(child, nextOwnerName);
		}
	};
	await visit(sourceFile.sourceFile, null);
}

async function readAnalyzedCapabilityFunction(
	project: Project,
	sourceFile: AnalyzedSourceFile,
	node: FunctionLikeDeclaration,
	ownerName: string | null,
	namespaceStack: readonly string[],
): Promise<AnalyzedCapabilityFunction | null> {
	// Overload signatures, `declare function`, and abstract methods have no body to scan;
	// the syntax rules reject `Capabilities` parameters on them.
	if (node.body == null) {
		return null;
	}
	const firstParam = node.parameters[0];
	if (firstParam == null) {
		return null;
	}
	const bag = capabilitiesParameter(sourceFile, firstParam);
	if (
		bag.kind === "invalid-props" ||
		bag.typeNode == null ||
		!isDiyCapabilitiesAnnotation(sourceFile, bag.typeNode)
	) {
		return null;
	}
	const typeNode = bag.typeNode;
	const parameterSymbol = await project.checker.getSymbolAtLocation(bag.name);
	/* c8 ignore next -- tsgo provides symbols for declared parameters. */
	if (parameterSymbol == null) {
		return null;
	}
	const declaredType = await declaredParameterType(project.checker, bag.name, parameterSymbol);
	/* c8 ignore next -- tsgo provides a type for parsed DIY Capabilities parameters. */
	if (declaredType == null) {
		return null;
	}
	const declaredCapabilityIds = await capabilityIds(project.checker, declaredType);
	const isGenericDeclaration = await isOpaqueCapabilitiesType(
		project.checker,
		sourceFile,
		typeNode,
	);
	const location = functionLocation(sourceFile, node);
	const localName = functionName(sourceFile, node, ownerName);
	const name = namespaceStack.length === 0 ? localName : `${namespaceStack.join(".")}.${localName}`;
	const unsupportedReasons: UnsupportedAnalysisReason[] = [];
	if (
		declaredCapabilityIds.size === 0 &&
		!isGenericDeclaration &&
		!isNeverCapabilitiesType(sourceFile, typeNode)
	) {
		unsupportedReasons.push({
			kind: (await isOpenCapabilityBagType(project.checker, sourceFile, typeNode))
				? "open-capability-bag"
				: "unresolved-declaration",
		});
	}
	return {
		column: location.column,
		declaredCapabilityIds,
		directCapabilityIds: new Set(),
		filePath: sourceFile.filePath,
		forwardedUses: [],
		id: nodeKey(node),
		isGenericDeclaration,
		isReportable: sourceFile.reportable,
		line: location.line,
		name,
		node,
		/* c8 ignore next -- parsed parameter names have a static name. */
		parameterName: staticName(bag.name) ?? "",
		parameterSymbol,
		propagatedCapabilitySources: new Map(),
		providerChecks: [],
		sourceFile,
		unsupportedReasons,
	};
}

function functionName(
	sourceFile: AnalyzedSourceFile,
	node: FunctionLikeDeclaration,
	ownerName: string | null,
): string {
	const named = nodeName(node);
	/* c8 ignore next -- owner-name handling is shared across methods, arrows, and function expressions. */
	if (
		ownerName != null &&
		(node.kind === SyntaxKind.MethodDeclaration ||
			node.kind === SyntaxKind.ArrowFunction ||
			node.kind === SyntaxKind.FunctionExpression)
	) {
		return ownerName;
	}
	if (named != null) {
		return named;
	}
	/* c8 ignore next -- anonymous function expressions with owner names return above. */
	if (ownerName != null) {
		return ownerName;
	}
	const location = locationForNode(sourceFile, node);
	return `<anonymous>@${location.line}:${location.column}`;
}

function functionLocation(
	sourceFile: AnalyzedSourceFile,
	node: FunctionLikeDeclaration,
): { readonly column: number; readonly line: number } {
	const start = node.getStart();
	const text = sourceFile.sourceFile.text.slice(start, node.end);
	const keywordIndex = text.search(/\b(function|async)\b|[A-Za-z_$][\w$]*\s*:/);
	/* c8 ignore next -- supported function-like syntax has a keyword or owner label. */
	const offset = keywordIndex < 0 ? start : start + keywordIndex;
	return locationForOffset(sourceFile.lineStarts(), offset);
}

export function compareAnalyzedCapabilityFunctions(
	left: AnalyzedCapabilityFunction,
	right: AnalyzedCapabilityFunction,
): number {
	/* c8 ignore next -- later operands are deterministic tie-break plumbing. */
	return (
		compareStrings(left.filePath, right.filePath) ||
		left.line - right.line ||
		left.column - right.column ||
		compareStrings(left.name, right.name)
	);
}
