import { createArchive, type Request, type Update } from './archive'

function send(message: Update) {
  self.postMessage(message)
}

self.onmessage = async (event: MessageEvent<Request>) => {
  try {
    const zip = await createArchive(event.data, (read) => send({ kind: 'progress', read }))
    send({ kind: 'result', zip })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to read these files.'
    send({ kind: 'error', message })
  }
}
