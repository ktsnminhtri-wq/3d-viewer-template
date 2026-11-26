import https from "node:https";
import crypto from "node:crypto";
import fs from "node:fs";

function fetchUrl(url, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location && maxRedirects > 0) {
        const nextUrl = new URL(res.headers.location, url).toString();
        return resolve(fetchUrl(nextUrl, maxRedirects - 1));
      }
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const body = Buffer.concat(chunks);
        resolve({
          finalUrl: url,
          status: res.statusCode,
          headers: res.headers,
          sha256: crypto.createHash("sha256").update(body).digest("hex"),
          rawBuffer: body,
          text: body.toString("utf8"),
          length: body.length
        });
      });
    }).on("error", reject);
  });
}

function cleanHtml(str) {
  return str.replace(/<script\b[^>]*static\.cloudflareinsights\.com[\s\S]*?<\/script>\s*/gi, "")
            .replace(/\r\n/g, "\n")
            .trim();
}

async function verify() {
  console.log("=== LIVE PRODUCTION VERIFICATION (https://app.tri-labs.com) ===");
  const preflight = JSON.parse(fs.readFileSync(".wrangler/projects-library-release/preflight.json", "utf8"));
  
  const testUrls = [
    { name: "Root /", url: "https://app.tri-labs.com/" },
    { name: "cloud", url: "https://app.tri-labs.com/cloud" },
    { name: "cloud.css", url: "https://app.tri-labs.com/cloud.css" },
    { name: "cloud-app.js", url: "https://app.tri-labs.com/cloud-app.js" },
    { name: "cloud-auth.js", url: "https://app.tri-labs.com/cloud-auth.js" },
    { name: "cloud-config.js", url: "https://app.tri-labs.com/cloud-config.js" },
    { name: "viewer", url: "https://app.tri-labs.com/viewer" },
    { name: "styles.css", url: "https://app.tri-labs.com/styles.css" },
    { name: "app.js", url: "https://app.tri-labs.com/app.js" },
    { name: "instancing-camera.js", url: "https://app.tri-labs.com/instancing-camera.js" },
    { name: "view", url: "https://app.tri-labs.com/view" },
    { name: "view-project.js", url: "https://app.tri-labs.com/view-project.js" }
  ];

  let allPass = true;
  for (const item of testUrls) {
    const res = await fetchUrl(item.url);
    const ok = res.status === 200;
    if (!ok) {
      allPass = false;
      console.error(`FAIL: [${res.status}] ${item.name} (${res.finalUrl})`);
    } else {
      console.log(`PASS: [${res.status}] ${item.name.padEnd(20)} ${res.length} bytes -> ${res.finalUrl}`);
    }

    if (item.name === "Root /" || item.name === "cloud") {
      const hasBrand = res.text.includes("3D Lab");
      const hasSearch = res.text.includes('id="projectSearchInput"');
      const hasGrid = res.text.includes('id="projectList"');
      const hasClerk = res.text.includes("cloud-auth.js");
      console.log(`      UI Checks -> Brand "3D Lab": ${hasBrand}, Search input: ${hasSearch}, Grid: ${hasGrid}, Auth: ${hasClerk}`);
      if (!hasBrand || !hasSearch || !hasGrid || !hasClerk) allPass = false;
    }
  }

  // Check preserved asset integrity against preflight baseline
  console.log("\n=== PRESERVED ASSET INTEGRITY (18 Unchanged Dependencies) ===");
  for (const asset of preflight.preservedAssets) {
    let checkUrl = `https://app.tri-labs.com/${asset.path}`;
    const res = await fetchUrl(checkUrl);
    const isHtml = asset.path.endsWith(".html");
    let match = false;
    if (isHtml) {
      const local = fs.readFileSync(`.wrangler/projects-library-release/rollback/${asset.path}`, "utf8");
      match = cleanHtml(local) === cleanHtml(res.text);
    } else {
      match = res.sha256 === asset.sha256;
    }

    if (!match) {
      console.error(`FAIL: Asset ${asset.path} content mismatch!`);
      allPass = false;
    } else {
      console.log(`PASS: ${asset.path.padEnd(32)} identical to baseline`);
    }
  }

  // Check updated asset integrity against release bundle
  console.log("\n=== RELEASED ASSET INTEGRITY (4 Approved Files) ===");
  for (const asset of preflight.overlaidAssets) {
    let checkUrl = `https://app.tri-labs.com/${asset.file}`;
    const res = await fetchUrl(checkUrl);
    const isHtml = asset.file.endsWith(".html");
    let match = false;
    if (isHtml) {
      const local = fs.readFileSync(`.wrangler/projects-library-release/site/${asset.file}`, "utf8");
      match = cleanHtml(local) === cleanHtml(res.text);
    } else {
      match = res.sha256 === asset.sha256;
    }

    if (!match) {
      console.error(`FAIL: Released asset ${asset.file} content mismatch!`);
      allPass = false;
    } else {
      console.log(`PASS: ${asset.file.padEnd(32)} identical to release bundle`);
    }
  }

  if (allPass) {
    console.log("\n>>> ALL PRODUCTION LIVE CHECKS PASSED WITH 100% INTEGRITY! <<<");
  } else {
    console.error("\n>>> SOME PRODUCTION CHECKS FAILED! <<<");
    process.exitCode = 1;
  }
}

verify().catch((err) => {
  console.error(err);
  process.exit(1);
});
