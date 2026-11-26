(() => {
  const params = new URLSearchParams(location.search);
  const projectId = params.get("project") || "";
  const localDefault = ["localhost", "127.0.0.1"].includes(location.hostname) ? "http://localhost:8787" : "";
  const apiBase = (params.get("api") || window.CLOUD_MVP_CONFIG?.apiBaseUrl || localDefault).replace(/\/$/, "");
  const viewerPath = window.CLOUD_MVP_CONFIG?.viewerPath || "./";
  const status = document.querySelector("#viewStatus");
  const error = document.querySelector("#viewError");

  async function openProject() {
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i.test(projectId) || !apiBase) throw new Error("Link dự án không hợp lệ.");
    const response = await fetch(`${apiBase}/api/projects/${encodeURIComponent(projectId)}`);
    const project = await response.json().catch(() => null);
    if (!response.ok) throw new Error(project?.error || "Không thể đọc thông tin dự án.");
    if (!project.ready) throw new Error("Mô hình chưa sẵn sàng để xem.");
    const model = `${apiBase}/api/projects/${encodeURIComponent(projectId)}/model`;
    const viewer = new URL(viewerPath, location.href);
    viewer.search = new URLSearchParams({ model, v: project.currentJobId || "ready", project: projectId, ...(params.get("api") ? { api: apiBase } : {}) }).toString();
    location.replace(viewer);
  }

  openProject().catch((reason) => {
    status.textContent = "Không thể mở mô hình";
    error.textContent = reason.message;
  });
})();
