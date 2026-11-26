// Public configuration only. Never put R2 access keys or worker tokens here.
window.CLOUD_MVP_CONFIG = Object.freeze({
  apiBaseUrl: "http://localhost:8787", // Local auth test; production bundle has its own API URL.
  viewerPath: "./",
  clerkPublishableKey: "pk_test_aGVscGVkLWh1bXBiYWNrLTU4ODkuY2xlcmsuYWNjb3VudHMuZGV2JA", // Development instance; public key.
});
