/**
 * Circuit elevation profiles and clean black-grid backdrop configuration.
 * Provides accurate per-folder elevation data for true 3D track rendering.
 */

const trackElevations = {
  Bahrain: { elevMin: 0, elevMax: 15, elevDelta: 15, profile: [0, 2, 5, 8, 12, 15, 14, 10, 5, 0, 2, 4, 3, 0] },
  Saudi_Arabia: { elevMin: 0, elevMax: 12, elevDelta: 12, profile: [0, 3, 7, 12, 10, 5, 2, 1, 0, 2, 5, 9, 6, 2] },
  Australia: { elevMin: 0, elevMax: 8, elevDelta: 8, profile: [0, 1, 3, 5, 8, 7, 4, 2, 0, 1, 3, 5, 4, 1] },
  Japan: { elevMin: 10, elevMax: 45, elevDelta: 35, profile: [10, 16, 26, 36, 42, 45, 34, 22, 14, 28, 38, 30, 18, 12] },
  China: { elevMin: 2, elevMax: 18, elevDelta: 16, profile: [2, 6, 12, 18, 15, 9, 4, 2, 4, 9, 14, 11, 6, 3] },
  Miami: { elevMin: 0, elevMax: 7, elevDelta: 7, profile: [0, 1, 3, 7, 5, 3, 1, 0, 1, 3, 6, 4, 2, 0] },
  Canada: { elevMin: 10, elevMax: 24, elevDelta: 14, profile: [10, 12, 17, 24, 22, 17, 13, 10, 12, 16, 20, 18, 14, 11] },
  Monaco: { elevMin: 2, elevMax: 42, elevDelta: 40, profile: [2, 12, 26, 42, 38, 28, 16, 6, 2, 4, 10, 18, 12, 4] },
  Portugal: { elevMin: 15, elevMax: 65, elevDelta: 50, profile: [15, 28, 46, 65, 52, 30, 18, 36, 58, 48, 28, 20, 26, 17] },
  Great_Britain: { elevMin: 10, elevMax: 25, elevDelta: 15, profile: [10, 13, 19, 25, 23, 18, 13, 10, 12, 16, 21, 22, 17, 12] },
  Austria: { elevMin: 5, elevMax: 68, elevDelta: 63, profile: [5, 18, 42, 64, 68, 56, 40, 26, 14, 6, 10, 20, 28, 12] },
  Belgium: { elevMin: 30, elevMax: 104, elevDelta: 74, profile: [30, 52, 84, 104, 96, 78, 52, 32, 38, 56, 82, 92, 68, 42] },
  Hungary: { elevMin: 5, elevMax: 32, elevDelta: 27, profile: [5, 10, 18, 26, 32, 28, 21, 13, 6, 9, 16, 22, 19, 10] },
  Italy: { elevMin: 10, elevMax: 22, elevDelta: 12, profile: [10, 13, 17, 22, 20, 17, 13, 10, 12, 15, 19, 18, 14, 11] },
  Madring: { elevMin: 6, elevMax: 34, elevDelta: 28, profile: [6, 12, 22, 34, 30, 24, 16, 9, 7, 14, 24, 28, 18, 9] },
  Baku: { elevMin: 0, elevMax: 28, elevDelta: 28, profile: [0, 4, 11, 21, 28, 24, 16, 8, 1, 0, 3, 9, 12, 5] },
  Istanbul: { elevMin: 8, elevMax: 54, elevDelta: 46, profile: [8, 18, 34, 54, 48, 36, 22, 12, 10, 20, 38, 44, 28, 14] },
  Singapore: { elevMin: 0, elevMax: 9, elevDelta: 9, profile: [0, 2, 5, 9, 8, 5, 2, 0, 1, 3, 6, 5, 3, 1] },
  USA: { elevMin: 5, elevMax: 46, elevDelta: 41, profile: [5, 24, 46, 38, 26, 16, 9, 6, 12, 22, 34, 30, 18, 8] },
  Mexico: { elevMin: 2200, elevMax: 2248, elevDelta: 48, profile: [2200, 2208, 2220, 2236, 2248, 2242, 2230, 2218, 2206, 2202, 2212, 2224, 2216, 2204] },
  Brazil: { elevMin: 10, elevMax: 52, elevDelta: 42, profile: [10, 14, 24, 38, 52, 46, 34, 22, 12, 16, 28, 42, 36, 18] },
  Las_Vegas: { elevMin: 0, elevMax: 8, elevDelta: 8, profile: [0, 2, 5, 8, 7, 4, 2, 0, 1, 3, 6, 5, 3, 1] },
  Qatar: { elevMin: 0, elevMax: 10, elevDelta: 10, profile: [0, 2, 5, 9, 10, 8, 5, 2, 0, 2, 5, 7, 4, 1] },
  Abu_Dhabi: { elevMin: 0, elevMax: 15, elevDelta: 15, profile: [0, 3, 8, 13, 15, 13, 9, 4, 1, 0, 4, 9, 10, 4] },
  Emilia_Romagna: { elevMin: 10, elevMax: 50, elevDelta: 40, profile: [10, 16, 28, 44, 50, 42, 30, 18, 11, 15, 24, 34, 26, 14] },
  India: { elevMin: 5, elevMax: 30, elevDelta: 25, profile: [5, 11, 20, 30, 27, 19, 11, 6, 8, 15, 23, 25, 16, 8] },
  Malaysia: { elevMin: 4, elevMax: 28, elevDelta: 24, profile: [4, 9, 17, 26, 28, 22, 14, 7, 5, 10, 19, 24, 15, 7] },
  Russia: { elevMin: 0, elevMax: 11, elevDelta: 11, profile: [0, 2, 6, 11, 9, 6, 3, 0, 1, 4, 7, 6, 3, 1] },
}

export function getRegionalBackdrop(trackFolder) {
  const elev = trackElevations[trackFolder] || trackElevations.Bahrain
  return {
    stageCss: '#06070c',
    skyTop: '#06070c',
    skyBottom: '#040508',
    glowColor: '#89b4fa',
    accentColor: '#f38ba8',
    gridColor: '#1b2030',
    terrainColor: '#0c0e16',
    waterColor: '#06070c',
    subtitle: '3D Telemetry Grid',
    elevMin: elev.elevMin,
    elevMax: elev.elevMax,
    elevDelta: elev.elevDelta,
  }
}

export function getTrackElevationAt(trackFolder, progress) {
  const track = trackElevations[trackFolder] || trackElevations.Bahrain
  const profile = track.profile
  const wrapped = ((Number.isFinite(progress) ? progress : 0) % 1 + 1) % 1
  const idx = wrapped * profile.length
  const i0 = Math.floor(idx) % profile.length
  const i1 = (i0 + 1) % profile.length
  const t = idx - Math.floor(idx)
  const smoothT = (1 - Math.cos(t * Math.PI)) * 0.5
  const elev = profile[i0] + (profile[i1] - profile[i0]) * smoothT
  const normZ = Math.max(0, Math.min(1, (elev - track.elevMin) / (track.elevDelta || 1)))
  const liftY = -normZ * 16
  const tierColors = ['#222536', '#272b3f', '#2d3249', '#343a54', '#3c4361', '#454d70']
  const tierIdx = Math.min(tierColors.length - 1, Math.floor(normZ * tierColors.length))
  return {
    elevM: Math.round(elev),
    normZ,
    liftY,
    tierColor: tierColors[tierIdx],
    elevDelta: track.elevDelta,
  }
}
