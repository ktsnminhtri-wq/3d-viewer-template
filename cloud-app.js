(() => {
  const CATALOG_KEY = "model-cloud-projects:v1";
  const TOKEN_PREFIX = "cloud-project-token:";
  const ACTIVE_STATUSES = new Set(["QUEUED", "PROCESSING"]);
  const STATUS_LABELS = {
    QUEUED: "Queued",
    PROCESSING: "Processing",
    READY: "Ready",
    FAILED: "Failed",
  };
  const ids = [
    "dashboardView", "detailView", "projectList", "emptyState", "dashboardError",
    "createProjectButton", "emptyCreateButton", "createDialog", "createProjectForm",
    "projectNameInput", "createError", "confirmCreateButton", "closeCreateDialogButton", "cancelCreateButton",
    "backButton", "detailTitle",
    "detailStatus", "detailFilename", "detailUpdated", "detailProjectId", "detailError",
    "readyActions", "openViewerLink", "copyShareButton", "uploadPanel", "uploadTitle",
    "uploadHelp", "modelFile", "fileLabel", "uploadButton", "progressPanel", "progressLabel",
    "progressValue", "progressBar", "readOnlyNote",
    "authView", "authMessage", "signInButton", "signOutButton", "currentUser", "authRetryButton",
    "legacyPanel", "legacyList", "legacyMessage",
    "projectSearchInput", "projectCountBadge", "userProfileArea", "userAvatar",
  ];
  const elements = Object.fromEntries(ids.map((id) => [id, document.getElementById(id)]));
  const params = new URLSearchParams(location.search);
  const localDefault = ["localhost", "127.0.0.1"].includes(location.hostname) ? "http://localhost:8787" : "";
  // Never send a session token to a URL supplied by an arbitrary dashboard link.
  const apiBase = (window.CLOUD_MVP_CONFIG?.apiBaseUrl || localDefault).replace(/\/$/, "");
  const viewerPath = window.CLOUD_MVP_CONFIG?.viewerPath || "./";
  let activeProject = null;
  let pollTimer = null;
  let uploadInProgress = false;
  let currentUser = null;
  let authGeneration = 0;
  let routeGeneration = 0;
  let legacyLoaded = false;
  let cachedProjects = [];
  let searchQuery = "";
  let createInProgress = false;
  let createDialogTrigger = null;
  let isBackdropPointerDown = false;

  function readCatalog() {
    let entries = [];
    try {
      const parsed = JSON.parse(localStorage.getItem(CATALOG_KEY) || "[]");
      if (Array.isArray(parsed)) entries = parsed;
    } catch {}
    const byId = new Map(entries
      .filter((entry) => entry && typeof entry.projectId === "string" && typeof entry.editToken === "string")
      .map((entry) => [entry.projectId, entry]));
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key?.startsWith(TOKEN_PREFIX)) continue;
      const projectId = key.slice(TOKEN_PREFIX.length);
      const editToken = localStorage.getItem(key);
      if (editToken && !byId.has(projectId)) byId.set(projectId, { projectId, editToken });
    }
    return [...byId.values()];
  }

  async function api(path, options = {}) {
    if (!apiBase) throw new Error("Cloud API URL is not configured.");
    const generation = authGeneration;
    const token = await window.CloudAuth.token();
    if (generation !== authGeneration || !currentUser) throw new Error("Authentication session has changed.");
    const headers = new Headers(options.headers);
    headers.set("Authorization", `Bearer ${token}`);
    const response = await fetch(`${apiBase}${path}`, { ...options, headers });
    const body = response.status === 204 ? null : await response.json().catch(() => null);
    if (generation !== authGeneration || !currentUser) throw new Error("Authentication session has changed.");
    if (response.status === 401) {
      authState({ status: "error", message: "Session expired. Please sign out and sign in again." });
    }
    if (!response.ok) throw new Error(body?.error || `Cloud API error (HTTP ${response.status}).`);
    return body;
  }

  function formatDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? "—" : new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  }

  function formatFileSize(bytes) {
    if (!bytes || bytes <= 0 || !Number.isFinite(bytes)) return "";
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatRelativeTime(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.valueOf())) return "";
    const diffSec = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
    if (diffSec < 60) return "just now";
    const diffMin = Math.round(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHour = Math.round(diffMin / 60);
    if (diffHour < 24) return `${diffHour}h ago`;
    const diffDay = Math.round(diffHour / 24);
    if (diffDay < 30) return `${diffDay}d ago`;
    return formatDate(value);
  }

  function statusLabel(project) {
    if (!project?.status) return "No Model";
    if (project.status === "FAILED" && project.ready) return "Update failed · Prior version active";
    return STATUS_LABELS[project.status] || project.status;
  }

  function makeStatus(project) {
    const status = document.createElement("span");
    status.className = "status-pill";
    const statusCode = project.ready ? "READY" : (project.status || "NO_MODEL");
    status.dataset.status = statusCode;
    const dot = document.createElement("span");
    dot.className = "status-dot";
    dot.setAttribute("aria-hidden", "true");
    status.append(dot, document.createTextNode(statusLabel(project)));
    return status;
  }

  function humanizeErrorMessage(message) {
    const text = String(message || "");
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(text)) {
      return "Không kết nối được máy chủ";
    }
    return text;
  }

  function setNotice(element, message = "") {
    if (!element) return;
    element.textContent = humanizeErrorMessage(message);
    element.hidden = !message;
  }

  function viewerURL(project) {
    const model = `${apiBase}/api/projects/${encodeURIComponent(project.projectId)}/model`;
    const url = new URL(viewerPath, location.href);
    url.search = new URLSearchParams({ model, v: project.currentJobId || "ready", project: project.projectId, ...(params.get("api") ? { api: apiBase } : {}) }).toString();
    return url.href;
  }

  function shareURL(project) {
    const url = new URL("./view.html", location.href);
    url.searchParams.set("project", project.projectId);
    if (params.get("api")) url.searchParams.set("api", apiBase);
    return url.href;
  }

  function thumbnailURL(project) {
    if (!project.thumbnailAvailable || !project.thumbnailVersion) return "";
    return `${apiBase}/api/projects/${encodeURIComponent(project.projectId)}/thumbnail/${encodeURIComponent(project.thumbnailVersion)}`;
  }

  function projectDetailURL(projectId) {
    const url = new URL("./cloud.html", location.href);
    url.searchParams.set("project", projectId);
    if (params.get("api")) url.searchParams.set("api", apiBase);
    return url.href;
  }

  function createThumbnailPlaceholder() {
    const placeholder = document.createElement("div");
    placeholder.className = "thumbnail-empty";
    placeholder.innerHTML = `
      <svg class="brand-cube" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="opacity: 0.35;" aria-hidden="true">
        <path d="M12 2.5L20.5 7.4V16.6L12 21.5L3.5 16.6V7.4L12 2.5Z"/>
        <path d="M12 2.5V21.5"/>
        <path d="M20.5 7.4L12 12.3L3.5 7.4"/>
      </svg>
    `;
    return placeholder;
  }

  function renderProjectCard(project) {
    const card = document.createElement("article");
    card.className = "project-card";
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", `Open ${project.projectName}`);

    // Thumbnail area (16:10 hero)
    const thumbnail = document.createElement("div");
    thumbnail.className = "project-thumbnail";

    if (project.ready) {
      const thumbnailSource = thumbnailURL(project);
      if (thumbnailSource) {
        const image = document.createElement("img");
        image.alt = project.projectName || "";
        image.loading = "lazy";
        image.decoding = "async";
        image.src = thumbnailSource;
        image.addEventListener("error", () => {
          image.remove();
          thumbnail.append(createThumbnailPlaceholder());
        });
        thumbnail.append(image);
      } else {
        thumbnail.append(createThumbnailPlaceholder());
      }
    } else if (project.status === "PROCESSING" || project.status === "QUEUED") {
      const proc = document.createElement("div");
      proc.className = "thumbnail-processing";
      proc.innerHTML = `
        <svg class="brand-cube processing-cube" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 2.5L20.5 7.4V16.6L12 21.5L3.5 16.6V7.4L12 2.5Z"/>
          <path d="M12 2.5V21.5"/>
          <path d="M20.5 7.4L12 12.3L3.5 7.4"/>
        </svg>
        <div class="processing-track" aria-hidden="true"><span class="processing-bar"></span></div>
        <span class="processing-label">${project.status === "QUEUED" ? "Queued for processing" : "Optimizing model…"}</span>
      `;
      thumbnail.append(proc);
    } else if (project.status === "FAILED") {
      const fail = document.createElement("div");
      fail.className = "thumbnail-empty";
      fail.innerHTML = `
        <span class="upload-pill-btn" style="color: #dc2626; border-color: rgba(220, 38, 38, 0.25);">
          Processing failed
        </span>
        <span class="upload-subtext">Click to manage and retry</span>
      `;
      thumbnail.append(fail);
    } else {
      // Empty / No model state
      const emptyZone = document.createElement("div");
      emptyZone.className = "thumbnail-empty";
      emptyZone.innerHTML = `
        <span class="upload-pill-btn">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
          Upload GLB
        </span>
        <span class="upload-subtext">or drag & drop</span>
      `;
      thumbnail.append(emptyZone);
    }

    // Body area: title, status dot + short status, relative updated time, hover/touch actions
    const body = document.createElement("div");
    body.className = "project-card-body";

    const rowTop = document.createElement("div");
    rowTop.className = "project-card-row-top";
    const title = document.createElement("h2");
    title.className = "project-card-title";
    title.textContent = project.projectName || "Untitled Project";
    rowTop.append(title);

    const rowBottom = document.createElement("div");
    rowBottom.className = "project-card-row-bottom";
    const statusBadge = document.createElement("span");
    statusBadge.className = "project-card-status";
    statusBadge.dataset.status = project.ready ? "READY" : (project.status || "NO_MODEL");
    const statusDot = document.createElement("span");
    statusDot.className = "status-dot";
    statusDot.setAttribute("aria-hidden", "true");
    statusBadge.append(statusDot, document.createTextNode(statusLabel(project)));

    const meta = document.createElement("span");
    meta.className = "project-card-meta";
    meta.textContent = formatRelativeTime(project.updatedAt) || "—";
    rowBottom.append(statusBadge, meta);

    const actions = document.createElement("div");
    actions.className = "project-card-actions";
    if (project.ready) {
      const openButton = document.createElement("a");
      openButton.className = "card-open-btn card-viewer-link";
      openButton.href = viewerURL(project);
      openButton.textContent = "Open ↗";
      openButton.title = "Open in 3D Viewer";
      openButton.addEventListener("click", (event) => event.stopPropagation());

      const copyButton = document.createElement("button");
      copyButton.type = "button";
      copyButton.className = "card-copy-btn";
      copyButton.textContent = "Copy link";
      copyButton.addEventListener("click", async (event) => {
        event.stopPropagation();
        try {
          await navigator.clipboard.writeText(shareURL(project));
          copyButton.textContent = "Copied";
          setTimeout(() => { copyButton.textContent = "Copy link"; }, 1800);
        } catch {
          copyButton.textContent = "Copy link";
        }
      });
      actions.append(openButton, copyButton);
    }

    // Retain card-link for test fixtures and keyboard navigation
    const link = document.createElement("a");
    link.className = "card-link";
    link.href = projectDetailURL(project.projectId);
    link.textContent = "Manage";
    actions.append(link);

    body.append(rowTop, rowBottom, actions);
    card.append(thumbnail, body);

    card.addEventListener("click", (event) => {
      if (event.target.closest(".card-open-btn, .card-copy-btn, .card-link")) return;
      navigateToProject(project.projectId);
    });
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        navigateToProject(project.projectId);
      }
    });

    return card;
  }

  function applyFilterAndRender() {
    let filtered = cachedProjects;
    if (searchQuery) {
      filtered = cachedProjects.filter((p) => {
        const name = (p.projectName || "").toLowerCase();
        const file = (p.sourceFilename || "").toLowerCase();
        return name.includes(searchQuery) || file.includes(searchQuery);
      });
    }

    if (elements.projectCountBadge) {
      const count = filtered.length;
      elements.projectCountBadge.textContent = `${count} ${count === 1 ? "model" : "models"}`;
    }

    if (cachedProjects.length > 0 && filtered.length === 0) {
      const notice = document.createElement("p");
      notice.className = "notice";
      notice.textContent = `No models found matching "${searchQuery}".`;
      elements.projectList.replaceChildren(notice);
    } else {
      elements.projectList.replaceChildren(...filtered.map(renderProjectCard));
    }

    elements.emptyState.hidden = cachedProjects.length > 0;
  }

  async function loadDashboard() {
    if (!currentUser) return;
    const generation = ++routeGeneration;
    clearTimeout(pollTimer);
    elements.dashboardView.hidden = false;
    elements.detailView.hidden = true;
    setNotice(elements.dashboardError);
    try {
      const result = await api("/api/projects");
      if (generation !== routeGeneration || !currentUser) return;
      cachedProjects = result.projects || [];
      applyFilterAndRender();
      if (!legacyLoaded) await loadLegacyProjects(new Set(cachedProjects.map((project) => project.projectId)));
      if (generation !== routeGeneration || !currentUser) return;
      if (cachedProjects.some((project) => ACTIVE_STATUSES.has(project.status))) {
        pollTimer = setTimeout(loadDashboard, 5000);
      }
    } catch (error) {
      if (generation !== routeGeneration || !currentUser) return;
      const msg = humanizeErrorMessage(error.message);
      elements.dashboardError.replaceChildren();
      const text = document.createElement("span");
      text.textContent = msg;
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "button";
      retry.textContent = "Retry";
      retry.addEventListener("click", () => loadDashboard());
      elements.dashboardError.append(text, retry);
      elements.dashboardError.hidden = false;
      pollTimer = setTimeout(loadDashboard, 10000);
    }
  }

  function renderDetail(project) {
    activeProject = project;
    const token = Boolean(currentUser);
    elements.detailTitle.textContent = project.projectName;
    const nextStatus = makeStatus(project);
    nextStatus.id = "detailStatus";
    elements.detailStatus.replaceWith(nextStatus);
    elements.detailStatus = nextStatus;
    elements.detailFilename.textContent = project.sourceFilename || "No model uploaded";
    elements.detailUpdated.textContent = formatDate(project.updatedAt);
    elements.detailProjectId.textContent = project.projectId;
    elements.readyActions.hidden = !project.ready;
    if (project.ready) elements.openViewerLink.href = viewerURL(project);
    setNotice(elements.detailError, project.status === "FAILED" ? statusLabel(project) : "");
    elements.uploadPanel.hidden = false;
    elements.readOnlyNote.hidden = Boolean(token);
    elements.modelFile.closest(".file-picker").hidden = !token;
    elements.uploadButton.hidden = !token;
    if (token) {
      elements.uploadTitle.textContent = project.ready ? "Replace Model" : "Upload Model";
      elements.uploadHelp.textContent = project.ready
        ? "The current ready model remains active until the new upload completes processing."
        : "Select a .glb file to begin processing.";
      elements.uploadButton.disabled = !elements.modelFile.files?.[0] || ACTIVE_STATUSES.has(project.status);
    } else {
      elements.uploadTitle.textContent = "View Access";
      elements.uploadHelp.textContent = "Viewing project information via public share link.";
    }
  }

  async function loadDetail(projectId) {
    if (!currentUser) return;
    const generation = ++routeGeneration;
    clearTimeout(pollTimer);
    elements.dashboardView.hidden = true;
    elements.detailView.hidden = false;
    activeProject = null;
    elements.detailTitle.textContent = "Loading…";
    elements.uploadPanel.hidden = true;
    elements.readyActions.hidden = true;
    try {
      const project = await api(`/api/projects/${encodeURIComponent(projectId)}/manage`);
      if (generation !== routeGeneration || !currentUser) return;
      renderDetail(project);
      if (ACTIVE_STATUSES.has(project.status) && !uploadInProgress) {
        pollTimer = setTimeout(() => loadDetail(projectId), 4000);
      }
    } catch (error) {
      if (generation !== routeGeneration || !currentUser) return;
      elements.detailTitle.textContent = "Unable to open project";
      elements.uploadPanel.hidden = true;
      elements.readyActions.hidden = true;
      setNotice(elements.detailError, error.message);
      await loadLegacyProjects(new Set(), projectId);
    }
  }

  function navigateToProject(projectId, replace = false) {
    history[replace ? "replaceState" : "pushState"](null, "", projectDetailURL(projectId));
    void loadDetail(projectId);
  }

  function openCreateDialog(event) {
    if (!currentUser) return;
    createDialogTrigger = event?.currentTarget || document.activeElement;
    createInProgress = false;
    elements.createProjectForm.reset();
    elements.projectNameInput.value = "";
    setNotice(elements.createError);
    elements.confirmCreateButton.disabled = false;
    if (elements.cancelCreateButton) elements.cancelCreateButton.disabled = false;
    if (elements.closeCreateDialogButton) elements.closeCreateDialogButton.disabled = false;
    elements.createDialog.showModal();
    requestAnimationFrame(() => elements.projectNameInput.focus());
  }

  function closeCreateDialog() {
    if (createInProgress) return;
    elements.createProjectForm.reset();
    elements.projectNameInput.value = "";
    setNotice(elements.createError);
    if (elements.createDialog.open) {
      elements.createDialog.close();
    }
    if (createDialogTrigger && typeof createDialogTrigger.focus === "function") {
      createDialogTrigger.focus();
    }
    createDialogTrigger = null;
  }

  elements.createProjectForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (createInProgress) return;
    const name = elements.projectNameInput.value.trim();
    if (!name) return elements.projectNameInput.focus();
    createInProgress = true;
    elements.confirmCreateButton.disabled = true;
    if (elements.cancelCreateButton) elements.cancelCreateButton.disabled = true;
    if (elements.closeCreateDialogButton) elements.closeCreateDialogButton.disabled = true;
    setNotice(elements.createError);
    try {
      const created = await api("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      createInProgress = false;
      elements.createDialog.close();
      createDialogTrigger = null;
      navigateToProject(created.projectId);
    } catch (error) {
      createInProgress = false;
      setNotice(elements.createError, error.message);
      elements.confirmCreateButton.disabled = false;
      if (elements.cancelCreateButton) elements.cancelCreateButton.disabled = false;
      if (elements.closeCreateDialogButton) elements.closeCreateDialogButton.disabled = false;
    }
  });

  function uploadFile(url, file) {
    return new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open("PUT", url);
      request.setRequestHeader("Content-Type", "model/gltf-binary");
      elements.progressPanel.classList.add("is-indeterminate");
      request.upload.addEventListener("progress", (event) => {
        if (!event.lengthComputable) return;
        elements.progressPanel.classList.remove("is-indeterminate");
        const percent = Math.round((event.loaded / event.total) * 100);
        elements.progressBar.style.width = `${percent}%`;
        elements.progressValue.textContent = `${percent}%`;
      });
      request.addEventListener("load", () => request.status >= 200 && request.status < 300
        ? resolve()
        : reject(new Error(`Upload failed (HTTP ${request.status}).`)));
      request.addEventListener("error", () => reject(new Error("Unable to connect to model storage.")));
      request.send(file);
    });
  }

  elements.modelFile.addEventListener("change", () => {
    const file = elements.modelFile.files?.[0];
    const valid = Boolean(file?.name.toLowerCase().endsWith(".glb"));
    elements.fileLabel.textContent = file?.name || "Choose .glb file";
    elements.uploadButton.disabled = !valid || uploadInProgress || ACTIVE_STATUSES.has(activeProject?.status);
    setNotice(elements.detailError, file && !valid ? "Please select a valid .glb file." : "");
  });

  elements.uploadButton.addEventListener("click", async () => {
    const file = elements.modelFile.files?.[0];
    const projectId = activeProject?.projectId;
    if (!file || !projectId || !currentUser) return;
    uploadInProgress = true;
    elements.uploadButton.disabled = true;
    elements.progressPanel.hidden = false;
    elements.progressPanel.classList.add("is-indeterminate");
    elements.progressLabel.textContent = "Preparing upload";
    elements.progressValue.textContent = "";
    elements.progressBar.style.width = "0%";
    setNotice(elements.detailError);
    try {
      const upload = await api(`/api/projects/${encodeURIComponent(projectId)}/uploads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name, contentType: file.type || "model/gltf-binary" }),
      });
      elements.progressLabel.textContent = "Uploading model";
      await uploadFile(upload.uploadUrl, file);
      elements.progressLabel.textContent = "Queueing for optimization";
      await api(`/api/projects/${encodeURIComponent(projectId)}/queue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: upload.jobId, filename: file.name }),
      });
      elements.progressPanel.hidden = true;
      elements.modelFile.value = "";
      elements.fileLabel.textContent = "Choose .glb file";
      await loadDetail(projectId);
    } catch (error) {
      setNotice(elements.detailError, error.message);
      elements.progressPanel.hidden = true;
    } finally {
      uploadInProgress = false;
      elements.uploadButton.disabled = !elements.modelFile.files?.[0] || ACTIVE_STATUSES.has(activeProject?.status);
    }
  });

  elements.copyShareButton.addEventListener("click", async () => {
    if (!activeProject?.ready) return;
    const share = shareURL(activeProject);
    try {
      await navigator.clipboard.writeText(share);
      elements.copyShareButton.textContent = "Copied!";
      setTimeout(() => { elements.copyShareButton.textContent = "Copy Link"; }, 1800);
    } catch {
      window.prompt("Copy project link:", share);
    }
  });

  elements.createProjectButton.addEventListener("click", openCreateDialog);
  elements.emptyCreateButton.addEventListener("click", openCreateDialog);
  elements.closeCreateDialogButton?.addEventListener("click", closeCreateDialog);
  elements.cancelCreateButton?.addEventListener("click", closeCreateDialog);

  elements.createDialog.addEventListener("cancel", (event) => {
    if (createInProgress) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    closeCreateDialog();
  });

  elements.createDialog.addEventListener("pointerdown", (event) => {
    if (event.target === elements.createDialog) {
      const rect = elements.createDialog.getBoundingClientRect();
      const isInside = (
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      );
      isBackdropPointerDown = !isInside;
    } else {
      isBackdropPointerDown = false;
    }
  });

  elements.createDialog.addEventListener("click", (event) => {
    if (isBackdropPointerDown && event.target === elements.createDialog) {
      const rect = elements.createDialog.getBoundingClientRect();
      const isInside = (
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      );
      if (!isInside) {
        closeCreateDialog();
      }
    }
    isBackdropPointerDown = false;
  });

  elements.createDialog.addEventListener("close", () => {
    if (!createInProgress) {
      elements.createProjectForm.reset();
      elements.projectNameInput.value = "";
      setNotice(elements.createError);
    }
  });
  elements.backButton.addEventListener("click", () => {
    const url = new URL("./cloud.html", location.href);
    if (params.get("api")) url.searchParams.set("api", apiBase);
    history.pushState(null, "", url);
    void loadDashboard();
  });
  addEventListener("popstate", () => {
    if (!currentUser) return;
    const projectId = new URLSearchParams(location.search).get("project");
    if (projectId) void loadDetail(projectId);
    else void loadDashboard();
  });

  // Search input and keyboard shortcut ⌘K / Ctrl+K
  elements.projectSearchInput?.addEventListener("input", () => {
    searchQuery = elements.projectSearchInput.value.trim().toLowerCase();
    applyFilterAndRender();
  });
  window.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      elements.projectSearchInput?.focus();
      elements.projectSearchInput?.select();
    }
  });

  async function loadLegacyProjects(ownedIds, onlyProjectId = null) {
    let catalog;
    try {
      catalog = readCatalog().filter((entry) => !ownedIds.has(entry.projectId) && (!onlyProjectId || entry.projectId === onlyProjectId));
    } catch {
      setNotice(elements.dashboardError, "Unable to read legacy browser projects.");
      return;
    }
    elements.legacyList.replaceChildren();
    elements.legacyMessage.textContent = "";
    elements.legacyPanel.hidden = !catalog.length;
    if (!catalog.length) { legacyLoaded = true; return; }
    try {
      const result = await api("/api/projects/list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projects: catalog.slice(0, 100) }),
      });
      legacyLoaded = catalog.length <= 100;
      const projects = result.projects.filter((project) => !ownedIds.has(project.projectId));
      elements.legacyPanel.hidden = !projects.length;
      if (onlyProjectId) elements.detailView.prepend(elements.legacyPanel);
      else elements.dashboardView.insertBefore(elements.legacyPanel, elements.projectList);
      for (const project of projects) {
        const row = document.createElement("div");
        row.className = "legacy-row";
        const title = document.createElement("span");
        title.textContent = project.projectName;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button";
        button.textContent = "Claim to this account";
        button.addEventListener("click", async () => {
          button.disabled = true;
          try {
            const credential = catalog.find((entry) => entry.projectId === project.projectId);
            await api(`/api/projects/${encodeURIComponent(project.projectId)}/claim`, {
              method: "POST",
              headers: { "X-Project-Token": credential.editToken },
            });
            legacyLoaded = false;
            row.remove();
            if (onlyProjectId) {
              elements.legacyPanel.hidden = true;
              await loadDetail(project.projectId);
            } else {
              await loadDashboard();
            }
          } catch (error) {
            elements.legacyMessage.textContent = error.message;
            button.disabled = false;
          }
        });
        row.append(title, button);
        elements.legacyList.append(row);
      }
    } catch (error) {
      elements.legacyMessage.textContent = error.message;
    }
  }

  function authState(state) {
    if (state.status === "signed-in" && currentUser?.id === state.user.id) return;
    ++authGeneration;
    ++routeGeneration;
    clearTimeout(pollTimer);
    currentUser = state.status === "signed-in" ? state.user : null;
    activeProject = null;
    legacyLoaded = false;
    cachedProjects = [];
    searchQuery = "";
    if (elements.projectSearchInput) elements.projectSearchInput.value = "";
    elements.projectList.replaceChildren();
    elements.legacyList.replaceChildren();
    elements.legacyPanel.hidden = true;
    elements.dashboardView.hidden = true;
    elements.detailView.hidden = true;
    createInProgress = false;
    createDialogTrigger = null;
    isBackdropPointerDown = false;
    if (elements.createDialog.open) elements.createDialog.close();
    elements.modelFile.value = "";
    elements.readyActions.hidden = true;
    elements.progressPanel.hidden = true;
    elements.authView.hidden = Boolean(currentUser);
    elements.createProjectButton.hidden = !currentUser;
    elements.currentUser.hidden = !currentUser;
    elements.currentUser.textContent = currentUser?.label || "";
    if (elements.userProfileArea) elements.userProfileArea.hidden = !currentUser;
    if (elements.userAvatar) {
      const label = currentUser?.label || "3D";
      elements.userAvatar.textContent = label.slice(0, 2).toUpperCase();
    }
    elements.signOutButton.hidden = !(currentUser || state.status === "error");
    elements.signInButton.hidden = state.status !== "signed-out";
    elements.authRetryButton.hidden = state.status !== "error";
    elements.authMessage.textContent = state.status === "error" ? state.message
      : state.status === "checking" ? "Checking session…"
      : "Sign in to manage projects and review models across your devices.";
    if (currentUser) {
      const projectId = new URLSearchParams(location.search).get("project");
      if (projectId) void loadDetail(projectId);
      else void loadDashboard();
    }
  }

  elements.signInButton.addEventListener("click", () => window.CloudAuth.signIn());
  elements.signOutButton.addEventListener("click", () => { void window.CloudAuth.signOut().catch(() => {}); });
  elements.authRetryButton.addEventListener("click", () => location.reload());
  void window.CloudAuth.init(apiBase, authState).catch((error) => authState({ status: "error", message: error.message }));
})();
