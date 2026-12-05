// A stand-in for `.output/server/index.mjs` so stack tests never need a real
// build. Only its existence matters: the stack tests read the template.
export const handler = async () => ({ statusCode: 200, body: 'fixture' })
