import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { SyntaxKind, getLeadingCommentRanges, getTokenAtPosition } from "typescript/unstable/ast";
import type { SourceFile } from "typescript/unstable/ast";
import { API } from "typescript/unstable/async";

import type { DiyAnalyzerViolation } from "../model/types.ts";
import { collectAnalyzedCapabilityFunctions } from "./capability-functions.ts";
import type { DiagnosticSuppression } from "./diagnostic-suppressions.ts";
import type {
	AnalyzedSourceFile,
	CheckerAnalysisProgram,
	NativeSyntaxProgram,
} from "./native-types.ts";
import { collectAnalyzedSourceFiles, localDiyPaths } from "./source-files.ts";
import { timeDeadCodePhase, timeDeadCodePhaseAsync } from "./timing.ts";

export async function buildCheckerAnalysisProgramFromFiles(
	coveredFiles: readonly string[],
	cwd: string,
	verbose?: (message: string) => void,
): Promise<CheckerAnalysisProgram> {
	const program = await buildNativeSyntaxProgramFromFiles(coveredFiles, cwd, verbose);
	return {
		...program,
		analyzedFunctions: await timeDeadCodePhaseAsync("capability analysis", () =>
			collectAnalyzedCapabilityFunctions(program.project, program.sourceFiles, verbose),
		),
	};
}

async function buildNativeSyntaxProgramFromFiles(
	coveredFiles: readonly string[],
	cwd: string,
	verbose?: (message: string) => void,
): Promise<NativeSyntaxProgram> {
	const coveredSet = new Set(coveredFiles);
	const configInfo = resolveProjectConfig(cwd, coveredFiles);
	verbose?.(`using TypeScript project ${configInfo.configPath}`);
	const api = new API({
		cwd,
		...(configInfo.configContent == null
			? {}
			: {
					fs: {
						/* c8 ignore next -- tsgo may ask for synthetic config existence before reading it. */
						fileExists: (fileName) => (fileName === configInfo.configPath ? true : undefined),
						readFile: (fileName) =>
							fileName === configInfo.configPath ? configInfo.configContent : undefined,
					},
				}),
	});
	try {
		verbose?.("building tsgo project");
		const snapshot = await timeDeadCodePhaseAsync("tsgo project build", () =>
			api.updateSnapshot({ openProject: configInfo.configPath }),
		);
		verbose?.("looking up tsgo project");
		const project = timeDeadCodePhase("tsgo project lookup", () =>
			snapshot.getProject(configInfo.configPath),
		);
		/* c8 ignore next -- openProject should always return the project it just opened. */
		if (project == null) {
			throw new Error(`Failed to open TypeScript project ${configInfo.configPath}.`);
		}
		verbose?.("collecting source files");
		const { sourceFiles, unanalyzedFiles } = await timeDeadCodePhaseAsync(
			"collect source files",
			() => collectAnalyzedSourceFiles(project, coveredSet, cwd, configInfo.configPath, verbose),
		);
		verbose?.(`collected ${sourceFiles.length} source files`);
		return {
			api,
			coveredFiles: sourceFiles
				.filter((sourceFile) => sourceFile.reportable)
				.map((sourceFile) => sourceFile.filePath),
			project,
			sourceFiles,
			suppressions: timeDeadCodePhase("collect suppressions", () => {
				verbose?.("collecting suppressions");
				return collectNativeSuppressions(sourceFiles.filter((sourceFile) => sourceFile.reportable));
			}),
			unanalyzedFiles,
		};
	} catch (error) {
		/* c8 ignore next -- tsgo project-open failures are surfaced before analysis starts. */
		await api.close();
		/* c8 ignore next -- tsgo project-open failures are surfaced before analysis starts. */
		throw error;
	}
}

export async function closeCheckerAnalysisProgram(program: CheckerAnalysisProgram): Promise<void> {
	await program.api.close();
}

function resolveProjectConfig(
	cwd: string,
	coveredFiles: readonly string[],
): { readonly configContent: string | null; readonly configPath: string } {
	const tsconfigPath = findConfigFile(cwd);
	if (tsconfigPath != null) {
		return { configContent: null, configPath: tsconfigPath };
	}
	const configPath = join(cwd, ".diy-tsgo.tsconfig.json");
	return {
		configContent: `${JSON.stringify(
			{
				compilerOptions: {
					allowImportingTsExtensions: true,
					lib: ["ES2022", "ESNext.Disposable"],
					module: "NodeNext",
					moduleResolution: "NodeNext",
					noEmit: true,
					paths: localDiyPaths(cwd),
					strict: true,
					target: "ES2022",
					types: [],
				},
				files: coveredFiles,
			},
			null,
			"\t",
		)}\n`,
		configPath,
	};
}

function findConfigFile(startDir: string): string | null {
	let current = resolve(startDir);
	while (true) {
		const candidate = join(current, "tsconfig.json");
		if (existsSync(candidate)) {
			return candidate;
		}
		const parent = dirname(current);
		if (parent === current) {
			return null;
		}
		current = parent;
	}
}

function collectNativeSuppressions(modules: readonly AnalyzedSourceFile[]): {
	readonly suppressions: readonly DiagnosticSuppression[];
	readonly violations: readonly DiyAnalyzerViolation[];
} {
	const suppressions: DiagnosticSuppression[] = [];
	const violations: DiyAnalyzerViolation[] = [];
	const directivePattern = /^(\s*)\/\/\s*diy-ignore-next-line\b(.*)$/;
	for (const sourceFile of modules) {
		const text = sourceFile.sourceFile.text;
		const lines = text.split(/\r?\n/);
		let lineStart = 0;
		for (const [index, lineText] of lines.entries()) {
			const start = lineStart;
			lineStart = text.indexOf("\n", start) + 1;
			const match = directivePattern.exec(lineText);
			if (match == null) {
				continue;
			}
			const line = index + 1;
			/* c8 ignore next -- directivePattern always captures indentation. */
			const column = (match[1]?.length ?? 0) + 1;
			if (!startsSingleLineComment(sourceFile.sourceFile, start + column - 1)) {
				continue;
			}
			/* c8 ignore next -- directivePattern always captures the directive suffix. */
			const suffix = match[2]?.trimStart() ?? "";
			if (!suffix.startsWith("--") || suffix.slice(2).trim().length === 0) {
				violations.push({
					column,
					filePath: sourceFile.filePath,
					line,
					name: "invalid diagnostic suppression",
					reason: "`diy-ignore-next-line` requires a non-empty reason after `--`.",
				});
				continue;
			}
			suppressions.push({
				column,
				filePath: sourceFile.filePath,
				line,
				targetLine: suppressionTargetLine(lines, index),
			});
		}
	}
	return { suppressions, violations };
}

/** Whether a real `//` comment token starts at `position`, not text inside a string, template, or block comment. */
function startsSingleLineComment(sourceFile: SourceFile, position: number): boolean {
	const token = getTokenAtPosition(sourceFile, position);
	return (
		getLeadingCommentRanges(sourceFile.text, token.pos)?.some(
			(comment) => comment.pos === position && comment.kind === SyntaxKind.SingleLineCommentTrivia,
		) ?? false
	);
}

function suppressionTargetLine(lines: readonly string[], index: number): number {
	let targetLine = lines.length + 1;
	for (let targetIndex = index + 1; targetIndex < lines.length; targetIndex += 1) {
		if (!commentOnlyLinePattern.test(lines[targetIndex]!)) {
			targetLine = targetIndex + 1;
			break;
		}
	}
	return targetLine;
}

const commentOnlyLinePattern = /^\s*(?:(?:\/\/.*)|(?:\/\*.*\*\/))\s*$/;
