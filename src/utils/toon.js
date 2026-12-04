/**
 * Parse a TOON (Token-Oriented Object Notation) string into a plain JS object.
 * Supports nested objects, inline primitive arrays, `- item` list arrays,
 * and tabular arrays (`key[N]{col1,col2}:`).
 */
export function parseToon(source) {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const root = {}
  const stack = [{ indent: -1, container: root, mode: 'object', columns: null }]

  for (const rawLine of lines) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue

    const indent = rawLine.length - rawLine.trimStart().length
    const trimmed = rawLine.trim()

    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
      stack.pop()
    }
    const parent = stack[stack.length - 1]

    if (parent.mode === 'tabular') {
      const cells = splitCsvLine(trimmed)
      const rowObj = {}
      parent.columns.forEach((col, idx) => {
        rowObj[col] = parseScalar(cells[idx] ?? '')
      })
      parent.container.push(rowObj)
      continue
    }

    if (parent.mode === 'list' && trimmed.startsWith('- ')) {
      parent.container.push(parseScalar(trimmed.slice(2).trim()))
      continue
    }

    const colonIdx = findKeyColon(trimmed)
    if (colonIdx === -1) continue

    const rawKey = trimmed.slice(0, colonIdx).trim()
    const rawVal = trimmed.slice(colonIdx + 1).trim()

    // Check tabular header: key[N]{c1,c2}
    const tabMatch = rawKey.match(/^([A-Za-z0-9_]+)\[(\d+)\]\{([^}]+)\}$/)
    if (tabMatch) {
      const key = tabMatch[1]
      const columns = tabMatch[3].split(',').map((c) => c.trim())
      const arr = []
      parent.container[key] = arr
      stack.push({ indent, container: arr, mode: 'tabular', columns })
      continue
    }

    // Check list or inline array header: key[N]
    const arrMatch = rawKey.match(/^([A-Za-z0-9_]+)\[(\d+)\]$/)
    if (arrMatch) {
      const key = arrMatch[1]
      if (rawVal) {
        parent.container[key] = splitCsvLine(rawVal).map(parseScalar)
      } else {
        const arr = []
        parent.container[key] = arr
        stack.push({ indent, container: arr, mode: 'list', columns: null })
      }
      continue
    }

    if (!rawVal) {
      const child = {}
      parent.container[rawKey] = child
      stack.push({ indent, container: child, mode: 'object', columns: null })
    } else {
      parent.container[rawKey] = parseScalar(rawVal)
    }
  }

  return root
}

function findKeyColon(line) {
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"' && line[i - 1] !== '\\') inQuotes = !inQuotes
    else if (ch === ':' && !inQuotes) return i
  }
  return -1
}

function splitCsvLine(line) {
  const out = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"' && line[i - 1] !== '\\') {
      inQuotes = !inQuotes
      cur += ch
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim())
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur.trim())
  return out
}

function parseScalar(val) {
  if (val === 'null') return null
  if (val === 'true') return true
  if (val === 'false') return false
  if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) {
    return val.slice(1, -1).replace(/\\"/g, '"')
  }
  if (/^-?\d+(\.\d+)?$/.test(val)) {
    return Number(val)
  }
  return val
}
