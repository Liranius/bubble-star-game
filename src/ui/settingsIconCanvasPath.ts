import type { Canvas2D } from '../game/canvas2d'
import type { CanvasRect } from './bubbleStarCanvasPrimitives'
import { BUBBLE_STAR_UI_DESIGN, SETTINGS_ICON_PATH } from './bubbleStarUiDesign'

type PointCommand = {
  type: 'move' | 'line'
  x: number
  y: number
}

type ArcCommand = {
  type: 'arc'
  startX: number
  startY: number
  radiusX: number
  radiusY: number
  rotation: number
  largeArc: 0 | 1
  sweep: 0 | 1
  x: number
  y: number
}

type CloseCommand = {
  type: 'close'
}

type SvgPathCommand = PointCommand | ArcCommand | CloseCommand

const TOKEN_PATTERN_SOURCE = '[a-zA-Z]|[-+]?(?:\\d*\\.\\d+|\\d+\\.?)(?:[eE][-+]?\\d+)?'
const SUPPORTED_COMMAND = /^[MmLlHhVvAaZz]$/

const tokenize = (path: string): string[] => {
  const tokens: string[] = []
  const tokenPattern = new RegExp(TOKEN_PATTERN_SOURCE, 'g')
  let previousEnd = 0
  let match = tokenPattern.exec(path)
  while (match) {
    const index = match.index
    if (!/^[\s,]*$/.test(path.slice(previousEnd, index))) {
      throw new Error(`Invalid SVG path near: ${path.slice(previousEnd, index + 1)}`)
    }
    tokens.push(match[0])
    previousEnd = index + match[0].length
    match = tokenPattern.exec(path)
  }
  if (!/^[\s,]*$/.test(path.slice(previousEnd))) {
    throw new Error(`Invalid SVG path near: ${path.slice(previousEnd)}`)
  }
  return tokens
}

const parseSvgPath = (path: string): readonly SvgPathCommand[] => {
  const tokens = tokenize(path)
  const commands: SvgPathCommand[] = []
  let index = 0
  let activeCommand = ''
  let currentX = 0
  let currentY = 0
  let subpathX = 0
  let subpathY = 0

  const readNumber = (): number => {
    const token = tokens[index]
    if (token === undefined || /^[a-zA-Z]$/.test(token)) {
      throw new Error(`Missing SVG path parameter for ${activeCommand}`)
    }
    index += 1
    const value = Number(token)
    if (!Number.isFinite(value)) throw new Error(`Invalid SVG path number: ${token}`)
    return value
  }

  const readFlag = (): 0 | 1 => {
    const value = readNumber()
    if (value !== 0 && value !== 1) throw new Error(`Invalid SVG arc flag: ${value}`)
    return value
  }

  while (index < tokens.length) {
    const token = tokens[index]
    if (/^[a-zA-Z]$/.test(token)) {
      if (!SUPPORTED_COMMAND.test(token)) {
        throw new Error(`Unsupported SVG path command: ${token}`)
      }
      activeCommand = token
      index += 1
    } else if (!activeCommand) {
      throw new Error(`SVG path must begin with a command, received: ${token}`)
    }

    const relative = activeCommand === activeCommand.toLowerCase()
    switch (activeCommand.toLowerCase()) {
      case 'm': {
        const x = readNumber() + (relative ? currentX : 0)
        const y = readNumber() + (relative ? currentY : 0)
        commands.push({ type: 'move', x, y })
        currentX = x
        currentY = y
        subpathX = x
        subpathY = y
        activeCommand = relative ? 'l' : 'L'
        break
      }
      case 'l': {
        const x = readNumber() + (relative ? currentX : 0)
        const y = readNumber() + (relative ? currentY : 0)
        commands.push({ type: 'line', x, y })
        currentX = x
        currentY = y
        break
      }
      case 'h': {
        const x = readNumber() + (relative ? currentX : 0)
        commands.push({ type: 'line', x, y: currentY })
        currentX = x
        break
      }
      case 'v': {
        const y = readNumber() + (relative ? currentY : 0)
        commands.push({ type: 'line', x: currentX, y })
        currentY = y
        break
      }
      case 'a': {
        const radiusX = readNumber()
        const radiusY = readNumber()
        const rotation = readNumber()
        const largeArc = readFlag()
        const sweep = readFlag()
        const x = readNumber() + (relative ? currentX : 0)
        const y = readNumber() + (relative ? currentY : 0)
        commands.push({
          type: 'arc',
          startX: currentX,
          startY: currentY,
          radiusX,
          radiusY,
          rotation,
          largeArc,
          sweep,
          x,
          y,
        })
        currentX = x
        currentY = y
        break
      }
      case 'z':
        commands.push({ type: 'close' })
        currentX = subpathX
        currentY = subpathY
        activeCommand = ''
        break
      default:
        throw new Error(`Unsupported SVG path command: ${activeCommand}`)
    }
  }

  return commands
}

const vectorAngle = (ux: number, uy: number, vx: number, vy: number): number =>
  Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)

const traceArc = (
  context: Canvas2D,
  rect: CanvasRect,
  viewBoxSize: number,
  command: ArcCommand,
): void => {
  let radiusX = Math.abs(command.radiusX)
  let radiusY = Math.abs(command.radiusY)
  if (radiusX === 0 || radiusY === 0) {
    context.lineTo(
      rect.x + (command.x * rect.width) / viewBoxSize,
      rect.y + (command.y * rect.height) / viewBoxSize,
    )
    return
  }
  if (command.startX === command.x && command.startY === command.y) return

  const rotation = (command.rotation * Math.PI) / 180
  const cosine = Math.cos(rotation)
  const sine = Math.sin(rotation)
  const halfDeltaX = (command.startX - command.x) / 2
  const halfDeltaY = (command.startY - command.y) / 2
  const primeX = cosine * halfDeltaX + sine * halfDeltaY
  const primeY = -sine * halfDeltaX + cosine * halfDeltaY
  const radiiScale = primeX ** 2 / radiusX ** 2 + primeY ** 2 / radiusY ** 2
  if (radiiScale > 1) {
    const factor = Math.sqrt(radiiScale)
    radiusX *= factor
    radiusY *= factor
  }

  const radiusXSquared = radiusX ** 2
  const radiusYSquared = radiusY ** 2
  const denominator = radiusXSquared * primeY ** 2 + radiusYSquared * primeX ** 2
  const numerator = Math.max(
    0,
    radiusXSquared * radiusYSquared - radiusXSquared * primeY ** 2 - radiusYSquared * primeX ** 2,
  )
  const direction = command.largeArc === command.sweep ? -1 : 1
  const coefficient = denominator === 0 ? 0 : direction * Math.sqrt(numerator / denominator)
  const centerPrimeX = (coefficient * radiusX * primeY) / radiusY
  const centerPrimeY = (coefficient * -radiusY * primeX) / radiusX
  const centerX = cosine * centerPrimeX - sine * centerPrimeY + (command.startX + command.x) / 2
  const centerY = sine * centerPrimeX + cosine * centerPrimeY + (command.startY + command.y) / 2
  const startVectorX = (primeX - centerPrimeX) / radiusX
  const startVectorY = (primeY - centerPrimeY) / radiusY
  const endVectorX = (-primeX - centerPrimeX) / radiusX
  const endVectorY = (-primeY - centerPrimeY) / radiusY
  const startAngle = vectorAngle(1, 0, startVectorX, startVectorY)
  let deltaAngle = vectorAngle(startVectorX, startVectorY, endVectorX, endVectorY)
  if (command.sweep === 0 && deltaAngle > 0) deltaAngle -= Math.PI * 2
  if (command.sweep === 1 && deltaAngle < 0) deltaAngle += Math.PI * 2

  const scaleX = rect.width / viewBoxSize
  const scaleY = rect.height / viewBoxSize
  context.save()
  context.translate(rect.x, rect.y)
  context.scale(scaleX, scaleY)
  context.ellipse(
    centerX,
    centerY,
    radiusX,
    radiusY,
    rotation,
    startAngle,
    startAngle + deltaAngle,
    command.sweep === 0,
  )
  context.restore()
}

const traceCommands = (
  context: Canvas2D,
  rect: CanvasRect,
  commands: readonly SvgPathCommand[],
  viewBoxSize: number,
): void => {
  if (rect.width <= 0 || rect.height <= 0) return
  const scaleX = rect.width / viewBoxSize
  const scaleY = rect.height / viewBoxSize
  for (const command of commands) {
    if (command.type === 'move' || command.type === 'line') {
      context[command.type === 'move' ? 'moveTo' : 'lineTo'](
        rect.x + command.x * scaleX,
        rect.y + command.y * scaleY,
      )
    } else if (command.type === 'arc') {
      traceArc(context, rect, viewBoxSize, command)
    } else {
      context.closePath()
    }
  }
}

export const traceSvgPath = (
  context: Canvas2D,
  rect: CanvasRect,
  path: string,
  viewBoxSize = 24,
): void => traceCommands(context, rect, parseSvgPath(path), viewBoxSize)

export const compileIconPath = (path: string, viewBoxSize: number) => {
  const commands = parseSvgPath(path)
  return (context: Canvas2D, rect: CanvasRect): void =>
    traceCommands(context, rect, commands, viewBoxSize)
}

export const traceSettingsIconPath = compileIconPath(
  SETTINGS_ICON_PATH,
  BUBBLE_STAR_UI_DESIGN.settingsIcon.viewBoxSize,
)
