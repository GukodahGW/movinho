npx tsc
npx esbuild dist/index.js --bundle --platform=node --target=node20 --format=cjs --outfile=dist/bot.cjs --sourcemap
