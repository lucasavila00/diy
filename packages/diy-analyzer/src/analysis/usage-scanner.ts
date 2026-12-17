import {
	SyntaxKind,
	isArrowFunction,
	isBinaryExpression,
	isBlock,
	isConditionalExpression,
	isJsxAttribute,
	isJsxExpression,
	isJsxSpreadAttribute,
	isObjectBindingPattern,
	isPropertyAssignment,
	isReturnStatement,
	isShorthandPropertyAssignment,
	isSpreadAssignment,
	isVariableDeclaration,
} from "typescript/unstable/ast";
import type {
	BinaryExpression,
	CallExpression,
	ComputedPropertyName,
	ElementAccessExpression,
	Expression,
	Identifier,
	JsxAttribute,
	Node,
	PropertyAccessExpression,
	VariableDeclaration,
} from "typescript/unstable/ast";
import type { Checker, Project, Type } from "typescript/unstable/async";

import {
	childNodes,
	locationForOffset,
	nodeName,
	objectLiteralProperties,
	staticName,
} from "./ast-utils.ts";
import {
	capabilityIds,
	expressionSymbol,
	expressionType,
	isCapabilitiesType,
	isImportedCapabilitiesValue,
	resolveCallSignature,
	sameSymbol,
	staticStringExpression,
	symbolId,
	unwrapExpression,
} from "./capability-types.ts";
import type {
	AnalyzedCapabilityFunction,
	AnalyzedSourceFile,
	ForwardedExpression,
	PropagationHelperName,
	UntrackedCapabilitiesPattern,
} from "./native-types.ts";
import { recordDeadCodeMetric } from "./timing.ts";

type ForwardedArgument = {
	readonly argument: Expression;
	readonly forwarded: ForwardedExpression;
	readonly index: number;
};

export async function scanFunctionBody(
	project: Project,
	analyzedFunction: AnalyzedCapabilityFunction,
): Promise<void> {
	let scannedNodes = 0;
	// Sequential depth-first walk: declarations register propagated capability
	// sources that later nodes in the same body look up.
	const visit = async (node: Node): Promise<void> => {
		scannedNodes += 1;
		await scanUntrackedFlow(project.checker, analyzedFunction, node);
		if (isVariableDeclaration(node)) {
			await scanPropagatedVariable(project.checker, analyzedFunction, node);
		} else if (isBinaryExpression(node)) {
			await scanPropagatedAssignment(project.checker, analyzedFunction, node);
		} else if (node.kind === SyntaxKind.PropertyAccessExpression) {
			await scanPropertyAccess(project, analyzedFunction, node as PropertyAccessExpression);
		} else if (node.kind === SyntaxKind.ElementAccessExpression) {
			await scanElementAccess(project, analyzedFunction, node as ElementAccessExpression);
		} else if (node.kind === SyntaxKind.CallExpression) {
			await scanCall(project, analyzedFunction, node as CallExpression);
		} else if (isJsxAttribute(node)) {
			await scanJsxAttribute(project, analyzedFunction, node);
		}
		for (const child of childNodes(node)) {
			await visit(child);
		}
	};
	await visit(analyzedFunction.node);
	if (analyzedFunction.isGenericDeclaration && analyzedFunction.directCapabilityIds.size > 0) {
		analyzedFunction.unsupportedReasons.push({ kind: "generic-direct-read" });
	}
	recordDeadCodeMetric("scanned AST nodes", scannedNodes);
}

// The bag is only followed into reads, call arguments, and plain local
// assignments. Report other value positions instead of losing the bag silently.
async function scanUntrackedFlow(
	checker: Checker,
	analyzedFunction: AnalyzedCapabilityFunction,
	node: Node,
): Promise<void> {
	const flow = untrackedFlowCandidates(node);
	if (flow == null) {
		return;
	}
	for (const expression of flow.expressions) {
		if ((await capabilitiesSourceExpression(checker, analyzedFunction, expression)) == null) {
			continue;
		}
		const location = locationForNode(analyzedFunction.sourceFile, expression);
		analyzedFunction.unsupportedReasons.push({
			column: location.column,
			kind: "untracked-capabilities-flow",
			line: location.line,
			pattern: flow.pattern,
		});
		return;
	}
}

function untrackedFlowCandidates(node: Node): {
	readonly expressions: readonly Expression[];
	readonly pattern: UntrackedCapabilitiesPattern;
} | null {
	if (isConditionalExpression(node)) {
		return { expressions: [node.whenTrue, node.whenFalse], pattern: "conditional" };
	}
	if (isBinaryExpression(node)) {
		const operator = node.operatorToken.kind;
		if (operator === SyntaxKind.QuestionQuestionToken || operator === SyntaxKind.BarBarToken) {
			return {
				expressions: [node.left, node.right],
				pattern: operator === SyntaxKind.QuestionQuestionToken ? "??" : "||",
			};
		}
		return null;
	}
	if (isSpreadAssignment(node) || isJsxSpreadAttribute(node)) {
		return { expressions: [node.expression], pattern: "object-spread" };
	}
	if (isPropertyAssignment(node)) {
		return { expressions: [node.initializer], pattern: "wrapper-object" };
	}
	if (isShorthandPropertyAssignment(node)) {
		// The name of a shorthand property `{ capabilities }` is an identifier reference.
		return { expressions: [node.name as Identifier], pattern: "wrapper-object" };
	}
	if (isReturnStatement(node) && node.expression != null) {
		return { expressions: [node.expression], pattern: "return" };
	}
	if (isArrowFunction(node) && !isBlock(node.body)) {
		return { expressions: [node.body], pattern: "return" };
	}
	return null;
}

async function scanPropertyAccess(
	project: Project,
	analyzedFunction: AnalyzedCapabilityFunction,
	node: PropertyAccessExpression,
): Promise<void> {
	const access = await capabilityAccess(project.checker, analyzedFunction, node);
	if (access == null) {
		return;
	}
	if (access.id == null) {
		const location = locationForNode(analyzedFunction.sourceFile, node);
		analyzedFunction.unsupportedReasons.push({
			column: location.column,
			kind: "dynamic-capability-access",
			line: location.line,
		});
		return;
	}
	analyzedFunction.directCapabilityIds.add(access.id);
}

async function scanElementAccess(
	project: Project,
	analyzedFunction: AnalyzedCapabilityFunction,
	node: ElementAccessExpression,
): Promise<void> {
	const access = await capabilityAccess(project.checker, analyzedFunction, node);
	if (access == null) {
		return;
	}
	if (access.id == null) {
		const location = locationForNode(analyzedFunction.sourceFile, node);
		analyzedFunction.unsupportedReasons.push({
			column: location.column,
			kind: "dynamic-capability-access",
			line: location.line,
		});
		return;
	}
	analyzedFunction.directCapabilityIds.add(access.id);
}

async function capabilityAccess(
	checker: Checker,
	analyzedFunction: AnalyzedCapabilityFunction,
	node: PropertyAccessExpression | ElementAccessExpression,
): Promise<{ readonly id: string | null } | null> {
	let firstAccess: PropertyAccessExpression | ElementAccessExpression = node;
	let current = unwrapExpression(accessExpression(node));
	while (
		current.kind === SyntaxKind.PropertyAccessExpression ||
		current.kind === SyntaxKind.ElementAccessExpression
	) {
		firstAccess = current as PropertyAccessExpression | ElementAccessExpression;
		current = unwrapExpression(accessExpression(firstAccess));
	}
	const source = await capabilitiesSourceExpression(checker, analyzedFunction, current);
	if (source == null) {
		return null;
	}
	let id: string | null;
	if (firstAccess.kind === SyntaxKind.PropertyAccessExpression) {
		const access = firstAccess as PropertyAccessExpression;
		if (access.name.kind === SyntaxKind.PrivateIdentifier || access.questionDotToken != null) {
			return { id: null };
		}
		id = staticName(access.name);
	} else {
		const access = firstAccess as ElementAccessExpression;
		if (access.questionDotToken != null) {
			return { id: null };
		}
		id = await staticStringExpression(checker, access.argumentExpression);
	}
	// Services provided locally by `extend`/`merge`/`override` are not reads of
	// the original parameter's services.
	if (id != null && source.provided.has(id)) {
		return null;
	}
	return { id };
}

function accessExpression(node: PropertyAccessExpression | ElementAccessExpression): Expression {
	return node.expression;
}

async function scanCall(
	project: Project,
	analyzedFunction: AnalyzedCapabilityFunction,
	node: CallExpression,
): Promise<void> {
	const helper = propagationHelperName(analyzedFunction.sourceFile, node);
	if (helper != null) {
		await scanHelperCall(project.checker, analyzedFunction, node, helper);
	}
	if (isCapabilitiesHelperCall(analyzedFunction.sourceFile, node)) {
		return;
	}
	const forwardedArguments: ForwardedArgument[] = [];
	for (const [index, argument] of node.arguments.entries()) {
		const forwarded = await forwardedExpression(project.checker, analyzedFunction, argument);
		if (forwarded == null) {
			continue;
		}
		forwardedArguments.push({ argument, forwarded, index });
	}
	if (forwardedArguments.length === 0) {
		return;
	}
	const signature = await resolveCallSignature(project.checker, node);
	for (const { argument, forwarded, index } of forwardedArguments) {
		/* c8 ignore next -- forwarded calls without signatures are reported below as unresolved. */
		const parameterType =
			signature == null ? undefined : await project.checker.getParameterType(signature, index);
		await addForwardedUse(project.checker, analyzedFunction, argument, forwarded, parameterType);
	}
}

// A JSX attribute is an argument: `<Page capabilities={capabilities} />` passes the bag
// to the property of the same name in the component's props.
async function scanJsxAttribute(
	project: Project,
	analyzedFunction: AnalyzedCapabilityFunction,
	node: JsxAttribute,
): Promise<void> {
	const argument =
		node.initializer != null && isJsxExpression(node.initializer)
			? node.initializer.expression
			: undefined;
	if (argument == null) {
		return;
	}
	const forwarded = await forwardedExpression(project.checker, analyzedFunction, argument);
	if (forwarded == null) {
		return;
	}
	const parameterType = await project.checker.getContextualType(argument);
	await addForwardedUse(project.checker, analyzedFunction, argument, forwarded, parameterType);
}

async function addForwardedUse(
	checker: Checker,
	analyzedFunction: AnalyzedCapabilityFunction,
	argument: Expression,
	forwarded: ForwardedExpression,
	parameterType: Type | undefined,
): Promise<void> {
	// Any parameter type other than DIY `Capabilities<...>` (any, unknown, structural
	// types, unions, library calls) hides which services the callee uses.
	if (parameterType == null || !(await isCapabilitiesType(checker, parameterType))) {
		const location = locationForNode(analyzedFunction.sourceFile, argument);
		analyzedFunction.unsupportedReasons.push({
			column: location.column,
			kind: "unresolved-forwarding",
			line: location.line,
		});
		return;
	}
	analyzedFunction.forwardedUses.push({
		provided: forwarded.provided,
		required: await capabilityIds(checker, parameterType),
	});
}

async function scanPropagatedVariable(
	checker: Checker,
	analyzedFunction: AnalyzedCapabilityFunction,
	node: VariableDeclaration,
): Promise<void> {
	if (node.initializer == null) {
		return;
	}
	const forwarded = await forwardedExpression(checker, analyzedFunction, node.initializer);
	if (forwarded == null) {
		return;
	}
	await addPropagatedTarget(checker, analyzedFunction, node.name, forwarded.provided);
}

async function scanPropagatedAssignment(
	checker: Checker,
	analyzedFunction: AnalyzedCapabilityFunction,
	node: BinaryExpression,
): Promise<void> {
	if (node.operatorToken.kind !== SyntaxKind.EqualsToken) {
		return;
	}
	const forwarded = await forwardedExpression(checker, analyzedFunction, node.right);
	if (forwarded == null) {
		return;
	}
	await addPropagatedTarget(checker, analyzedFunction, node.left, forwarded.provided);
}

async function addPropagatedTarget(
	checker: Checker,
	analyzedFunction: AnalyzedCapabilityFunction,
	target: Node,
	provided: ReadonlySet<string>,
): Promise<void> {
	if (
		target.kind !== SyntaxKind.ObjectBindingPattern &&
		target.kind !== SyntaxKind.ObjectLiteralExpression
	) {
		await addPropagatedSource(checker, analyzedFunction, target, provided);
		return;
	}
	// Destructuring reads each named capability; the syntax lint rejects the alias itself.
	const elements = isObjectBindingPattern(target)
		? target.elements
		: objectLiteralProperties(target);
	for (const element of elements) {
		const { dotDotDotToken, name, propertyName } = element as {
			readonly dotDotDotToken?: Node;
			readonly name?: Node;
			readonly propertyName?: Node;
		};
		const key = propertyName ?? name;
		// Rest elements and spread assignments do not read a named capability.
		if (dotDotDotToken != null || key == null) {
			continue;
		}
		const id =
			key.kind === SyntaxKind.ComputedPropertyName
				? await staticStringExpression(checker, (key as ComputedPropertyName).expression)
				: staticName(key);
		if (id == null) {
			const location = locationForNode(analyzedFunction.sourceFile, key);
			analyzedFunction.unsupportedReasons.push({
				column: location.column,
				kind: "dynamic-capability-access",
				line: location.line,
			});
			continue;
		}
		analyzedFunction.directCapabilityIds.add(id);
	}
}

function isCapabilitiesHelperCall(sourceFile: AnalyzedSourceFile, node: CallExpression): boolean {
	const expression = node.expression;
	return (
		expression.kind === SyntaxKind.PropertyAccessExpression &&
		isImportedCapabilitiesValue(sourceFile, (expression as PropertyAccessExpression).expression)
	);
}

// The analyzer follows the bag only in a simple helper call shape.
// The bag must be the first argument. A helper call that takes the bag must not be
// an argument of another helper call.
async function scanHelperCall(
	checker: Checker,
	analyzedFunction: AnalyzedCapabilityFunction,
	call: CallExpression,
	helper: PropagationHelperName,
): Promise<void> {
	const sourceFile = analyzedFunction.sourceFile;
	for (const [index, argument] of call.arguments.entries()) {
		const location = locationForNode(sourceFile, argument);
		const inner = propagationHelperName(sourceFile, argument);
		if (inner != null) {
			if (
				await takesBagFirst(checker, analyzedFunction, unwrapExpression(argument) as CallExpression)
			) {
				analyzedFunction.unsupportedReasons.push({
					...location,
					inner,
					kind: "nested-capabilities-helper",
					outer: helper,
				});
			}
		} else if (
			index > 0 &&
			(await capabilitiesSourceExpression(checker, analyzedFunction, argument)) != null
		) {
			analyzedFunction.unsupportedReasons.push({
				...location,
				helper,
				kind: "capabilities-not-first-helper-argument",
			});
		}
	}
	if (await takesBagFirst(checker, analyzedFunction, call)) {
		analyzedFunction.providerChecks.push({
			...locationForNode(sourceFile, call),
			extra: await providedCapabilityIds(checker, sourceFile, argumentsAfterFirst(call)),
			helper,
		});
	}
}

async function takesBagFirst(
	checker: Checker,
	analyzedFunction: AnalyzedCapabilityFunction,
	call: CallExpression,
): Promise<boolean> {
	const firstArgument = call.arguments[0];
	return (
		/* c8 ignore next -- helper calls in fixtures pass at least one argument. */
		firstArgument != null &&
		(await capabilitiesSourceExpression(checker, analyzedFunction, firstArgument)) != null
	);
}

async function forwardedExpression(
	checker: Checker,
	analyzedFunction: AnalyzedCapabilityFunction,
	argument: Expression,
): Promise<ForwardedExpression | null> {
	const expression = unwrapExpression(argument);
	const source = await capabilitiesSourceExpression(checker, analyzedFunction, expression);
	if (source != null) {
		return source;
	}
	if (propagationHelperName(analyzedFunction.sourceFile, expression) == null) {
		return null;
	}
	// The bag is the first argument. Later arguments replace the services that they give.
	const call = expression as CallExpression;
	const firstArgument = call.arguments[0];
	/* c8 ignore next -- propagation helper calls used as forwarded values pass a source argument. */
	const firstSource =
		firstArgument == null
			? null
			: await capabilitiesSourceExpression(checker, analyzedFunction, firstArgument);
	if (firstSource == null) {
		return null;
	}
	const provided = new Set(firstSource.provided);
	for (const id of await providedCapabilityIds(
		checker,
		analyzedFunction.sourceFile,
		argumentsAfterFirst(call),
	)) {
		provided.add(id);
	}
	return { provided };
}

async function providedCapabilityIds(
	checker: Checker,
	sourceFile: AnalyzedSourceFile,
	expressions: readonly Expression[],
): Promise<ReadonlySet<string>> {
	const provided = new Set<string>();
	for (const expression of expressions) {
		for (const id of objectLiteralCapabilityIds(sourceFile, expression)) {
			provided.add(id);
		}
		const type = await expressionType(checker, expression);
		/* c8 ignore next -- expressions passed to capability helpers have checker types. */
		if (type == null) {
			continue;
		}
		for (const id of await capabilityIds(checker, type)) {
			provided.add(id);
		}
	}
	return provided;
}

function objectLiteralCapabilityIds(
	sourceFile: AnalyzedSourceFile,
	expression: Expression,
): ReadonlySet<string> {
	const ids = new Set<string>();
	const unwrapped = unwrapExpression(expression);
	let objectLiteral = unwrapped.kind === SyntaxKind.ObjectLiteralExpression ? unwrapped : null;
	if (unwrapped.kind === SyntaxKind.CallExpression) {
		const call = unwrapped as CallExpression;
		/* c8 ignore next -- capability factory calls in fixtures pass their provider object. */
		objectLiteral = isCapabilitiesCreateCall(sourceFile, call) ? (call.arguments[0] ?? null) : null;
	}
	if (objectLiteral == null || objectLiteral.kind !== SyntaxKind.ObjectLiteralExpression) {
		return ids;
	}
	for (const property of objectLiteralProperties(objectLiteral)) {
		const name = nodeName(property);
		if (name != null) {
			ids.add(name);
		}
	}
	return ids;
}

function isCapabilitiesCreateCall(sourceFile: AnalyzedSourceFile, call: CallExpression): boolean {
	const callee = call.expression;
	if (callee.kind !== SyntaxKind.PropertyAccessExpression) {
		return false;
	}
	const propertyAccess = callee as PropertyAccessExpression;
	return (
		staticName(propertyAccess.name) === "create" &&
		isImportedCapabilitiesValue(sourceFile, propertyAccess.expression)
	);
}

function argumentsAfterFirst(call: CallExpression): readonly Expression[] {
	const args: Expression[] = [];
	for (const [index, argument] of call.arguments.entries()) {
		if (index > 0) {
			args.push(argument);
		}
	}
	return args;
}

function propagationHelperName(
	sourceFile: AnalyzedSourceFile,
	expression: Expression,
): PropagationHelperName | null {
	const unwrapped = unwrapExpression(expression);
	if (unwrapped.kind !== SyntaxKind.CallExpression) {
		return null;
	}
	const callee = (unwrapped as CallExpression).expression;
	if (callee.kind !== SyntaxKind.PropertyAccessExpression) {
		return null;
	}
	const propertyAccess = callee as PropertyAccessExpression;
	const name = staticName(propertyAccess.name);
	if (
		(name === "extend" || name === "merge" || name === "override") &&
		isImportedCapabilitiesValue(sourceFile, propertyAccess.expression)
	) {
		return name;
	}
	return null;
}

async function addPropagatedSource(
	checker: Checker,
	analyzedFunction: AnalyzedCapabilityFunction,
	node: Node,
	provided: ReadonlySet<string>,
): Promise<void> {
	const id = symbolId(await checker.getSymbolAtLocation(node));
	if (id != null) {
		analyzedFunction.propagatedCapabilitySources.set(id, new Set(provided));
	}
}

async function capabilitiesSourceExpression(
	checker: Checker,
	analyzedFunction: AnalyzedCapabilityFunction,
	expression: Expression,
): Promise<ForwardedExpression | null> {
	const symbol = await expressionSymbol(checker, expression);
	if (sameSymbol(symbol, analyzedFunction.parameterSymbol)) {
		return { provided: new Set() };
	}
	const id = symbolId(symbol);
	const provided = id == null ? undefined : analyzedFunction.propagatedCapabilitySources.get(id);
	return provided == null ? null : { provided };
}

export function locationForNode(
	sourceFile: AnalyzedSourceFile,
	node: Node,
): { readonly column: number; readonly line: number } {
	return locationForOffset(sourceFile.lineStarts(), node.getStart());
}
