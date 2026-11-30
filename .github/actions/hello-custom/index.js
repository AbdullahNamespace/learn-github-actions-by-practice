// Inputs arrive as INPUT_<NAME> environment variables (name upper-cased, hyphens kept).
// المدخلات تصل كمتغيرات بيئة بالشكل INPUT_<NAME>.
const fs = require("node:fs");

// أزل أسطر جديدة: مدخل خبيث قد يحقن مخرجات إضافية في GITHUB_OUTPUT
const who = (process.env["INPUT_WHO-TO-GREET"] || "Hero").replace(/[\r\n]+/g, " ");
const greeting = `Hello, ${who}! 🦸`;

console.log(greeting);

// Outputs are appended to the file named by GITHUB_OUTPUT.
fs.appendFileSync(process.env.GITHUB_OUTPUT, `greeting=${greeting}\n`);