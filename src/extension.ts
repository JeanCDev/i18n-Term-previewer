import * as fs from 'fs';
import * as vscode from 'vscode';
import * as path from 'path';

const termsCache = new Map<string, any>();
let watcher: vscode.FileSystemWatcher | undefined;

async function loadTerms(workspaceFolders: readonly vscode.WorkspaceFolder[] | undefined) {
    if (!workspaceFolders) return;

    const folder = workspaceFolders[0];
    const config = vscode.workspace.getConfiguration('json-term-preview');
    const termsRelativePath = config.get<string>('termsPath');

    console.log('json-term-preview: termsPath from config:', termsRelativePath);

    if (!termsRelativePath) {
        console.log('json-term-preview: termsPath is not set. Clearing cache.');
        termsCache.clear();
        return;
    }

    const termsPath = path.join(folder.uri.fsPath, termsRelativePath);
    console.log('json-term-preview: Full path to terms folder:', termsPath);

    if (!fs.existsSync(termsPath)) {
        console.log('json-term-preview: Terms folder does not exist. Clearing cache.');
        termsCache.clear();
        return;
    }

    termsCache.clear();
    const files = fs.readdirSync(termsPath).filter(f => f.endsWith('.json'));

    for (const file of files) {
        try {
            const filePath = path.join(termsPath, file);
            const content = fs.readFileSync(filePath, 'utf-8');
            const lang = path.basename(file, '.json');
            termsCache.set(lang, JSON.parse(content));
        } catch (e) {
            console.error(`json-term-preview: Error parsing ${file}:`, e);
        }
    }
}

export function activate(context: vscode.ExtensionContext) {
    console.log('json-term-preview: Extension is now active!');
    loadTerms(vscode.workspace.workspaceFolders);
    const config = vscode.workspace.getConfiguration('json-term-preview');
    const termsRelativePath = config.get<string>('termsPath');

    if (termsRelativePath && vscode.workspace.workspaceFolders) {
        const termsPath = path.join(vscode.workspace.workspaceFolders[0].uri.fsPath, termsRelativePath);
        watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(termsPath, '*.json'));
        watcher.onDidChange(() => loadTerms(vscode.workspace.workspaceFolders));
        watcher.onDidCreate(() => loadTerms(vscode.workspace.workspaceFolders));
        watcher.onDidDelete(() => loadTerms(vscode.workspace.workspaceFolders));
    }

    vscode.workspace.onDidChangeConfiguration(e => {
        if (e.affectsConfiguration('json-term-preview.termsPath')) {
            loadTerms(vscode.workspace.workspaceFolders);
        }
    });

    const hoverProvider = vscode.languages.registerHoverProvider(
        ['typescript', 'javascript', 'typescriptreact', 'javascriptreact'],
        {
            provideHover(document, position) {
                const range = document.getWordRangeAtPosition(position, /"[^"]*"|'[^']*'|\d+(\.\d+)?/);
                if (!range) return;

                let key = document.getText(range);
                if (/^\d+(\.\d+)?$/.test(key)) {
                    key = key;
                } else {
                    key = key.slice(1, -1);
                }
                console.log(`json-term-preview: Hovering over key: ${key}`);

                if (termsCache.size === 0) return;

                const results: string[] = [];
                termsCache.forEach((terms, lang) => {
                    if (terms[key]) {
                        results.push(`**${lang}**: ${terms[key]}`);
                    }
                });

                if (results.length > 0) {
                    const markdown = new vscode.MarkdownString(results.join('\n\n'));
                    return new vscode.Hover(markdown);
                }

                return null;
            }
        }
    );

    context.subscriptions.push(hoverProvider);

    if (watcher) {
        context.subscriptions.push(watcher);
    }
}

export function deactivate() {
    if (watcher) {
        watcher.dispose();
    }
}
