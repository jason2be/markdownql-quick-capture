const states = new Map();

function capabilityContext(request) {
  const value = request.context && request.context.state && request.context.state.capabilityContext;
  if (!value || !value.windowHandle) throw new Error("Quick Capture requires an active utility window.");
  return value;
}

async function capability(request, operation, parameters, directAction) {
  const context = capabilityContext(request);
  return markdownql.capabilities.request({
    windowHandle: context.windowHandle,
    windowGeneration: context.windowGeneration,
    workspaceGeneration: context.workspaceGeneration,
    documentGeneration: context.documentGeneration,
    capabilityID: "workspace.capture",
    operation,
    parameters: parameters || {},
    userActionToken: directAction ? context.userActionToken : undefined
  });
}

function localState(request) {
  const key = request.context.identity.contributionID;
  const initial = (request.context && request.context.state) || {};
  if (!states.has(key)) states.set(key, {
    title: initial.prefillTitle || "", content: initial.prefillContent || "", destination: "inbox", templateName: "",
    context: null, templates: [], result: null
  });
  return states.get(key);
}

function tree(local) {
  const children = [
    { id: "capture-heading", type: "label", text: "Quick Capture", systemImage: "square.and.pencil" }
  ];
  if (!local.context || !local.context.available) {
    children.push({ id: "capture-no-workspace", type: "empty-state", title: "Choose a workspace first", detail: "Quick Capture never falls back to your home folder.", systemImage: "folder.badge.questionmark" });
    return { id: "capture-root", type: "column", children };
  }
  children.push({ id: "capture-workspace", type: "text", text: `Workspace: ${local.context.workspaceName}` });
  children.push({ id: "capture-title", type: "text-field", value: local.title, placeholder: "Title" });
  children.push({ id: "capture-content", type: "text-area", value: local.content, placeholder: "Capture Markdown" });
  children.push({ id: "capture-destination", type: "picker", title: "Destination", selection: local.destination, options: [
    { id: "inbox", title: "Inbox" }, { id: "daily-note", title: "Daily Note" }
  ] });
  if (local.templates.length) children.push({ id: "capture-template", type: "picker", title: "Template", selection: local.templateName, options: [{ id: "", title: "No Template" }, ...local.templates.map(name => ({ id: name, title: name }))] });
  children.push({ id: "capture-commit", type: "action-button", title: "Capture", actionID: "commit", arguments: {} });
  if (local.result) children.push({ id: "capture-result", type: "text", text: `Saved ${local.result.fileName}` });
  return { id: "capture-root", type: "column", children };
}

async function render(request) {
  const local = localState(request);
  local.context = await capability(request, "contexts", {}, false);
  local.templates = (await capability(request, "templates", {}, false)).templates || [];
  return tree(local);
}

async function handleEvent(request) {
  const local = localState(request);
  const changed = request.event && request.event.fieldChanged;
  if (changed && request.nodeID === "capture-title") local.title = changed.value;
  if (changed && request.nodeID === "capture-content") local.content = changed.value;
  const selected = request.event && request.event.selectionChanged;
  if (selected && request.nodeID === "capture-destination") local.destination = selected.value;
  if (selected && request.nodeID === "capture-template") local.templateName = selected.value;
  const action = request.event && request.event.action;
  if (action && action.actionID === "commit") {
    local.result = await capability(request, "commit", {
      title: local.title, content: local.content, destination: local.destination,
      templateName: local.templateName || null
    }, true);
    local.title = ""; local.content = "";
  }
  return { root: tree(local) };
}

markdownql.registerCommand("open-capture", () => ({ requested: true }));
markdownql.registerSurface("capture-window", render, handleEvent);
