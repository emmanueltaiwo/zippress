import type { Item } from './archive'

export function toItems(files: FileList | File[]) {
  return Array.from(files, (file) => ({ file, path: file.webkitRelativePath || file.name }))
}

interface DropItem extends DataTransferItem {
  getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>
}

// Request every handle within the drop event. The browser clears its drag
// data store as soon as we yield, even if other entries are still pending.
function rootOf(item: DropItem) {
  const entry = item.webkitGetAsEntry?.()
  const file = item.getAsFile()
  // A direct File also works on file:// where legacy entry.file() can fail.
  if (file && !entry?.isDirectory) return { file }
  const handle = item.getAsFileSystemHandle?.().catch(() => null)
  return { entry, handle }
}

export async function readDrop(data: DataTransfer, signal: AbortSignal) {
  const plain = Array.from(data.files)
  const roots = Array.from(data.items)
    .filter((item) => item.kind === 'file')
    .map(rootOf)
  if (!roots.length) return toItems(plain)
  const result: Item[] = []
  async function walk(handle: FileSystemHandle, prefix = '') {
    signal.throwIfAborted()
    if (handle.kind === 'file') {
      const file = await (handle as FileSystemFileHandle).getFile()
      result.push({ file, path: prefix + file.name })
    } else {
      for await (const child of (handle as FileSystemDirectoryHandle).values()) {
        await walk(child, prefix + handle.name + '/')
      }
    }
  }
  async function legacy(entry: FileSystemEntry, prefix = '') {
    signal.throwIfAborted()
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) =>
        (entry as FileSystemFileEntry).file(resolve, reject),
      )
      result.push({ file, path: prefix + file.name })
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      // DirectoryReader may return as few as 100 children at a time.
      for (;;) {
        const page = await new Promise<FileSystemEntry[]>((resolve, reject) =>
          reader.readEntries(resolve, reject),
        )
        if (!page.length) break
        for (const child of page) await legacy(child, prefix + entry.name + '/')
      }
    }
  }
  for (const [i, root] of roots.entries()) {
    signal.throwIfAborted()
    if (root.file) result.push({ file: root.file, path: root.file.name })
    else {
      const handle = await root.handle
      if (handle) await walk(handle)
      else if (root.entry) await legacy(root.entry)
      else if (plain[i]) result.push({ file: plain[i], path: plain[i].name })
      else throw Error('Missing file')
    }
  }
  return result
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(blob)
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
