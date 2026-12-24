export default {
  serverExternalPackages: ["playwright-core", "@sparticuz/chromium"],
  outputFileTracingIncludes: {
    "/api/tender-check": ["./node_modules/@sparticuz/chromium/bin/**/*", "./node_modules/playwright-core/lib/**/*"]
  }
};
