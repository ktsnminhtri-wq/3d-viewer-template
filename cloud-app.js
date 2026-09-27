(() => {
  const CATALOG_KEY = "model-cloud-projects:v1";
  const TOKEN_PREFIX = "cloud-project-token:";
  const ACTIVE_STATUSES = new Set(["QUEUED", "PROCESSING"]);
  const STATUS_LABELS = {
    QUEUED: "Đang chờ máy xử lý",
    PROCESSING: "Đang tối ưu mô hình…",
    READY: "Sẵn sàng để xem",
    FAILED: "Xử lý thất bại",
  };
  const ids = [
    "dashboardView", "detailView", "projectList", "emptyState", "dashboardError",
    "createProjectButton", "emptyCreateButton", "createDialog", "createProjectForm",
    "projectNameInput", "createError", "confirmCreateButton", "backButton", "detailTitle",
    "detailStatus", "detailFilename", "detailUpdated", "detailProjectId", "detailError",
    "readyActions", "openViewerLink", "copyShareButton", "uploadPanel", "uploadTitle",
    "uploadHelp", "modelFile", "fileLabel", "uploadButton", "progressPanel", "progressLabel",
    "progressValue", "progressBar", "readOnlyNote",
  ];
  const elements = Object.fromEntries(ids.map((id) => [id, document.getElementById(id)]));
  const params = new URLSearchParams(location.search);
  const localDefault = ["localhost", "127.0.0.1"].includes(location.hostname) ? "http://localhost:8787" : "";
  const apiBase = (params.get("api") || window.CLOUD_MVP_CONFIG?.apiBaseUrl || localDefault).replace(/\/$/, "");
  const viewerPath = window.CLOUD_MVP_CONFIG?.viewerPath || "./";
  let activeProject = null;
  let pollTimer = null;
  let uploadInProgress = false;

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

  function saveProjectCredential(projectId, editToken) {
    const catalog = readCatalog().filter((entry) => entry.projectId !== projectId);
    catalog.push({ projectId, editToken });
    localStorage.setItem(CATALOG_KEY, JSON.stringify(catalog));
    localStorage.setItem(`${TOKEN_PREFIX}${projectId}`, editToken);
  }

  function projectToken(projectId) {
    return readCatalog().find((entry) => entry.projectId === projectId)?.editToken || "";
  }

  async function api(path, options = {}) {
    if (!apiBase) throw new Error("Chưa cấu hình Cloud API URL.");
    const response = await fetch(`${apiBase}${path}`, options);
    const body = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) throw new Error(body?.error || `Cloud API trả về HTTP ${response.status}.`);
    return body;
  }

  function formatDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? "—" : new Intl.DateTimeFormat("vi-VN", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  }

  function statusLabel(project) {
    if (!project?.status) return "Chưa có mô hình";
    if (project.status === "FAILED" && project.ready) return "Model mới bị lỗi · bản cũ vẫn an toàn";
    return STATUS_LABELS[project.status] || project.status;
  }

  function makeStatus(project) {
    const status = document.createElement("span");
    status.className = "status-pill";
    status.dataset.status = project.status || "";
    status.textContent = statusLabel(project);
    return status;
  }

  function setNotice(element, message = "") {
    element.textContent = message;
    element.hidden = !message;
  }

  function viewerURL(project) {
    const model = `${apiBase}/api/projects/${encodeURIComponent(project.projectId)}/model`;
    const url = new URL(viewerPath, location.href);
    url.search = new URLSearchParams({ model, v: project.currentJobId || "ready" }).toString();
    return url.href;
  }

  function shareURL(project) {
    const url = new URL("./view.html", location.href);
    url.searchParams.set("project", project.projectId);
    if (params.get("api")) url.searchParams.set("api", apiBase);
    return url.href;
  }

  function projectDetailURL(projectId) {
    const url = new URL("./cloud.html", location.href);
    url.searchParams.set("project", projectId);
    if (params.get("api")) url.searchParams.set("api", apiBase);
    return url;
  }

  function renderProjectCard(project) {
    const card = document.createElement("article");
    card.className = "project-card";
    const header = document.createElement("div");
    header.className = "project-card-header";
    const title = document.createElement("h2");
    title.textContent = project.projectName;
    header.append(title, makeStatus(project));
    const file = document.createElement("p");
    file.className = "project-file";
    file.textContent = project.sourceFilename || "Chưa tải model";
    const footer = document.createElement("div");
    footer.className = "project-card-footer";
    const updated = document.createElement("time");
    updated.dateTime = project.updatedAt || "";
    updated.textContent = formatDate(project.updatedAt);
    const link = document.createElement("a");
    link.className = "card-link";
    link.href = projectDetailURL(project.projectId);
    link.textContent = "Mở dự án";
    footer.append(updated, link);
    card.append(header, file, footer);
    return card;
  }

  async function loadDashboard() {
    clearTimeout(pollTimer);
    elements.dashboardView.hidden = false;
    elements.detailView.hidden = true;
    setNotice(elements.dashboardError);
    const catalog = readCatalog();
    if (!catalog.length) {
      elements.projectList.replaceChildren();
      elements.emptyState.hidden = false;
      return;
    }
    try {
      const result = await api("/api/projects/list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projects: catalog }),
      });
      const projects = result.projects || [];
      elements.projectList.replaceChildren(...projects.map(renderProjectCard));
      elements.emptyState.hidden = projects.length > 0;
      if (projects.some((project) => ACTIVE_STATUSES.has(project.status))) pollTimer = setTimeout(loadDashboard, 5000);
    } catch (error) {
      setNotice(elements.dashboardError, error.message);
      pollTimer = setTimeout(loadDashboard, 10000);
    }
  }

  function renderDetail(project) {
    activeProject = project;
    const token = projectToken(project.projectId);
    elements.detailTitle.textContent = project.projectName;
    const nextStatus = makeStatus(project);
    nextStatus.id = "detailStatus";
    elements.detailStatus.replaceWith(nextStatus);
    elements.detailStatus = nextStatus;
    elements.detailFilename.textContent = project.sourceFilename || "Chưa tải model";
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
      elements.uploadTitle.textContent = project.ready ? "Thay model" : "Tải model lên";
      elements.uploadHelp.textContent = project.ready
        ? "Bản hiện tại vẫn hoạt động cho tới khi model mới xử lý thành công."
        : "Chọn một file GLB để bắt đầu xử lý.";
      elements.uploadButton.disabled = !elements.modelFile.files?.[0] || ACTIVE_STATUSES.has(project.status);
    } else {
      elements.uploadTitle.textContent = "Quyền xem";
      elements.uploadHelp.textContent = "Bạn đang xem thông tin dự án qua link công khai.";
    }
  }

  async function loadDetail(projectId) {
    clearTimeout(pollTimer);
    elements.dashboardView.hidden = true;
    elements.detailView.hidden = false;
    try {
      const project = await api(`/api/projects/${encodeURIComponent(projectId)}`);
      renderDetail(project);
      if (ACTIVE_STATUSES.has(project.status) && !uploadInProgress) pollTimer = setTimeout(() => loadDetail(projectId), 4000);
    } catch (error) {
      elements.detailTitle.textContent = "Không thể mở dự án";
      setNotice(elements.detailError, error.message);
    }
  }

  function navigateToProject(projectId, replace = false) {
    history[replace ? "replaceState" : "pushState"](null, "", projectDetailURL(projectId));
    void loadDetail(projectId);
  }

  function openCreateDialog() {
    elements.createProjectForm.reset();
    setNotice(elements.createError);
    elements.createDialog.showModal();
    requestAnimationFrame(() => elements.projectNameInput.focus());
  }

  elements.createProjectForm.addEventListener("submit", async (event) => {
    if (event.submitter?.value === "cancel") return;
    event.preventDefault();
    const name = elements.projectNameInput.value.trim();
    if (!name) return elements.projectNameInput.focus();
    elements.confirmCreateButton.disabled = true;
    setNotice(elements.createError);
    try {
      const created = await api("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      saveProjectCredential(created.projectId, created.editToken);
      elements.createDialog.close();
      navigateToProject(created.projectId);
    } catch (error) {
      setNotice(elements.createError, error.message);
    } finally {
      elements.confirmCreateButton.disabled = false;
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
        const percent = Math.round(event.loaded / event.total * 100);
        elements.progressBar.style.width = `${percent}%`;
        elements.progressValue.textContent = `${percent}%`;
      });
      request.addEventListener("load", () => request.status >= 200 && request.status < 300
        ? resolve()
        : reject(new Error(`Upload thất bại (HTTP ${request.status}).`)));
      request.addEventListener("error", () => reject(new Error("Không thể kết nối tới kho lưu trữ.")));
      request.send(file);
    });
  }

  elements.modelFile.addEventListener("change", () => {
    const file = elements.modelFile.files?.[0];
    const valid = Boolean(file?.name.toLowerCase().endsWith(".glb"));
    elements.fileLabel.textContent = file?.name || "Chọn file .glb";
    elements.uploadButton.disabled = !valid || uploadInProgress || ACTIVE_STATUSES.has(activeProject?.status);
    setNotice(elements.detailError, file && !valid ? "Vui lòng chọn đúng file .glb." : "");
  });

  elements.uploadButton.addEventListener("click", async () => {
    const file = elements.modelFile.files?.[0];
    const projectId = activeProject?.projectId;
    const editToken = projectToken(projectId);
    if (!file || !projectId || !editToken) return;
    uploadInProgress = true;
    elements.uploadButton.disabled = true;
    elements.progressPanel.hidden = false;
    elements.progressPanel.classList.add("is-indeterminate");
    elements.progressLabel.textContent = "Đang chuẩn bị upload";
    elements.progressValue.textContent = "";
    elements.progressBar.style.width = "0%";
    setNotice(elements.detailError);
    try {
      const upload = await api(`/api/projects/${encodeURIComponent(projectId)}/uploads`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Project-Token": editToken },
        body: JSON.stringify({ filename: file.name, contentType: file.type || "model/gltf-binary" }),
      });
      elements.progressLabel.textContent = "Đang upload";
      await uploadFile(upload.uploadUrl, file);
      elements.progressLabel.textContent = "Đang đưa vào hàng đợi";
      await api(`/api/projects/${encodeURIComponent(projectId)}/queue`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Project-Token": editToken },
        body: JSON.stringify({ jobId: upload.jobId, filename: file.name }),
      });
      elements.progressPanel.hidden = true;
      elements.modelFile.value = "";
      elements.fileLabel.textContent = "Chọn file .glb";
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
      elements.copyShareButton.textContent = "Đã sao chép";
      setTimeout(() => { elements.copyShareButton.textContent = "Sao chép link"; }, 1800);
    } catch {
      window.prompt("Sao chép link này:", share);
    }
  });

  elements.createProjectButton.addEventListener("click", openCreateDialog);
  elements.emptyCreateButton.addEventListener("click", openCreateDialog);
  elements.backButton.addEventListener("click", () => {
    const url = new URL("./cloud.html", location.href);
    if (params.get("api")) url.searchParams.set("api", apiBase);
    history.pushState(null, "", url);
    void loadDashboard();
  });
  addEventListener("popstate", () => {
    const projectId = new URLSearchParams(location.search).get("project");
    if (projectId) void loadDetail(projectId);
    else void loadDashboard();
  });

  const initialProject = params.get("project");
  if (initialProject) void loadDetail(initialProject);
  else void loadDashboard();
})();
