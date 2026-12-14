// Serve the locked, upstream ESM bundle from this origin only on explicit opt-in.
// Model weights are never stored in the app repo, Vercel or Supabase Storage.
const { copyFileSync } = require('node:fs')
const { join, dirname } = require('node:path')
const entry = require.resolve('@mlc-ai/web-llm')
copyFileSync(entry, join(__dirname, '../public/ask-runtime-0.2.89.js'))
copyFileSync(join(dirname(entry), '../LICENSE'), join(__dirname, '../public/ask-runtime-0.2.89.LICENSE.txt'))
