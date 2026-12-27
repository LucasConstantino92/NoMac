// Liga o editor ao serviço de cada linguagem: completar, ajuda, definição, usos, renomear, correções e erros enquanto digita.
const KINDS = ['Text', 'Method', 'Function', 'Constructor', 'Field', 'Variable', 'Class', 'Interface', 'Module', 'Property', 'Unit', 'Value', 'Enum', 'Keyword', 'Snippet', 'Color', 'File', 'Reference', 'Folder', 'EnumMember', 'Constant', 'Struct', 'Event', 'Operator', 'TypeParameter'];
const LANGS = ['swift', 'dart', 'typescript', 'javascript'];

// pathOf(model) diz o arquivo do projeto; modelOf(path) carrega um arquivo que ainda não está aberto; openFile mostra.
export function createIde({ monaco, api, tr, editor, pathOf, modelOf, openFile, saveAll, onProblems }) {
  const R = (r) => new monaco.Range(r.start.line + 1, r.start.character + 1, r.end.line + 1, r.end.character + 1);
  const pos = (p) => ({ line: p.lineNumber - 1, character: p.column - 1 });
  const lsp = (r) => ({ start: { line: r.startLineNumber - 1, character: r.startColumn - 1 }, end: { line: r.endLineNumber - 1, character: r.endColumn - 1 } });
  const text = (d) => (typeof d === 'string' ? d : d?.value ?? '');
  const ask = (what, model, more) => { const path = pathOf(model); return path ? api('ide/ask', { what, path, text: model.getValue(), ...more }) : null; };
  const quiet = (what, model, more) => Promise.resolve(ask(what, model, more)).catch(() => null);
  const live = new Map();      // arquivo -> problemas de agora
  let on = false;

  const places = async (list) => Promise.all((list ?? []).slice(0, 200).map(async (l) => ({ uri: (await modelOf(l.path)).uri, range: R(l.range) })));
  const workspaceEdit = async (files) => ({ edits: (await Promise.all(files.map(async (f) => { const { uri } = await modelOf(f.path, true); return f.edits.map((e) => ({ resource: uri, versionId: undefined, textEdit: { range: R(e.range), text: e.newText } })); }))).flat() });

  for (const language of LANGS) {
    const L = monaco.languages;
    L.registerCompletionItemProvider(language, {
      triggerCharacters: ['.'],
      provideCompletionItems: async (model, position) => {
        const r = await quiet('completion', model, pos(position)), w = model.getWordUntilPosition(position);
        const word = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: w.startColumn, endColumn: position.column };
        return { incomplete: !!r?.isIncomplete, suggestions: (r?.items ?? r ?? []).map((i) => ({
          label: i.label, kind: L.CompletionItemKind[KINDS[(i.kind ?? 1) - 1]] ?? 18, detail: i.detail, documentation: text(i.documentation), sortText: i.sortText, filterText: i.filterText, preselect: i.preselect,
          insertText: i.textEdit?.newText ?? i.insertText ?? i.label, insertTextRules: i.insertTextFormat === 2 ? 4 : 0, range: i.textEdit?.range ? R(i.textEdit.range) : word,
          additionalTextEdits: i.additionalTextEdits?.map((e) => ({ range: R(e.range), text: e.newText })) })) };
      },
    });
    L.registerHoverProvider(language, { provideHover: async (model, position) => { const r = await quiet('hover', model, pos(position)); return r?.contents ? { contents: [r.contents].flat().map((c) => ({ value: text(c) })), range: r.range && R(r.range) } : null; } });
    L.registerDefinitionProvider(language, { provideDefinition: async (model, position) => places(await quiet('definition', model, pos(position))) });
    L.registerReferenceProvider(language, { provideReferences: async (model, position) => places(await quiet('references', model, pos(position))) });
    L.registerSignatureHelpProvider(language, { signatureHelpTriggerCharacters: ['(', ','], provideSignatureHelp: async (model, position) => {
      const r = await quiet('signature', model, pos(position));
      return r?.signatures?.length ? { dispose() {}, value: { activeSignature: r.activeSignature ?? 0, activeParameter: r.activeParameter ?? 0, signatures: r.signatures.map((s) => ({ label: s.label, documentation: text(s.documentation), parameters: (s.parameters ?? []).map((p) => ({ label: p.label, documentation: text(p.documentation) })) })) } } : null;
    } });
    L.registerDocumentSymbolProvider(language, { provideDocumentSymbols: async (model) => {
      const make = (s) => ({ name: s.name, detail: s.detail ?? '', kind: s.kind - 1, tags: [], range: R(s.range), selectionRange: R(s.selectionRange), children: (s.children ?? []).map(make) });
      return ((await quiet('symbols', model)) ?? []).filter((s) => s.range).map(make);
    } });
    L.registerDocumentFormattingEditProvider(language, { provideDocumentFormattingEdits: async (model, o) => ((await quiet('format', model, { tabSize: o.tabSize })) ?? []).map((e) => ({ range: R(e.range), text: e.newText })) });
    L.registerRenameProvider(language, { provideRenameEdits: async (model, position, newName) => {
      try {
        await saveAll();
        const files = await ask('rename', model, { ...pos(position), newName });
        if (!files?.length) return { edits: [], rejectReason: tr('Não dá para renomear isto.') };
        const edit = await workspaceEdit(files);
        setTimeout(() => saveAll().catch(() => {}), 300);
        return edit;
      } catch (e) { return { edits: [], rejectReason: tr(e.message) }; }
    } });
    L.registerCodeActionProvider(language, { provideCodeActions: async (model, range) => {
      const own = (live.get(pathOf(model)) ?? []).filter((p) => monaco.Range.areIntersectingOrTouching(R(p.range), range)).flatMap((p) => p.fixes);
      const more = await quiet('actions', model, { range: lsp(range) }) ?? [], seen = new Set();
      const all = [...own, ...more].filter((a) => a.edits.length && !seen.has(a.title) && seen.add(a.title)).slice(0, 12);
      return { actions: await Promise.all(all.map(async (a) => ({ title: a.title, kind: 'quickfix', edit: await workspaceEdit(a.edits) }))), dispose() {} };
    } });
  }
  monaco.editor.registerEditorOpener({ openCodeEditor: async (_, uri, at) => {
    const path = pathOf(monaco.editor.getModel(uri));
    if (!path) return false;
    await openFile(path, at?.startLineNumber ?? at?.lineNumber, at?.startColumn ?? at?.column);
    return true;
  } });

  let timer;
  const push = (model) => { const path = pathOf(model); if (path) api('ide/change', { path, text: model.getValue() }).then((r) => { on = r.on; builtin(); }).catch(() => {}); };
  editor.onDidChangeModel(() => { const m = editor.getModel(); if (m) push(m); });
  editor.onDidChangeModelContent(() => { clearTimeout(timer); timer = setTimeout(() => editor.getModel() && push(editor.getModel()), 250); });
  // O ajudante próprio do editor não conhece as bibliotecas do projeto: sai de cena quando o serviço responde.
  const ts = monaco.typescript ?? monaco.languages.typescript;
  let was = null;
  function builtin() {
    if (was === on) return; was = on;
    for (const d of [ts.javascriptDefaults, ts.typescriptDefaults]) d.setModeConfiguration({ completionItems: !on, hovers: !on, documentSymbols: !on, definitions: !on, references: !on, documentHighlights: true, rename: !on, diagnostics: !on, documentRangeFormattingEdits: !on, signatureHelp: !on, onTypeFormattingEdits: !on, codeActions: !on, inlayHints: false });
  }
  return {
    live,
    event(e) { live.set(e.path, e.items); onProblems(e.path); },
    closed(path) { live.delete(path); api('ide/close', { path }).catch(() => {}); },
    reset() { live.clear(); on = false; builtin(); },
    again() { const m = editor.getModel(); if (m) push(m); },
    markers: (path) => live.get(path)?.map((p) => ({ ...R(p.range), message: p.message, severity: p.kind === 'error' ? 8 : 4 })),
    problems: () => [...live].flatMap(([file, items]) => items.map((p) => ({ kind: p.kind, file, name: file.split('/').pop(), line: p.range.start.line + 1, column: p.range.start.character + 1, message: p.message }))),
  };
}
