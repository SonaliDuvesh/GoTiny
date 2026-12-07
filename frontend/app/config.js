/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */
export const config = {
    locale: "en",
    plant: {
        seedCount: 180,
        defaultVariant: 1
    },
    anatomy: {
        receptacleRadius: 0.3,
        acheneLength: 0.4,
        acheneRadius: 0.048,
        beakLength: 0.92,
        beakRadius: 0.005,
        bristleLength: 0.56,
        bristleRadius: 0.0013,
        bristleSegments: 6,
        bristleOpenAngle: 1.28,
        seedPolarLimit: 2.62,
        stemRadius: 0.12,
        stemCurve: [
            [-0.22, -2, 0.06],
            [-1.35, -5, 0.32],
            [-3.5, -10, 0.9],
            [-7.8, -24, 2.1]
        ],
        bractCount: 15,
        bractLength: 1.35
    },
    tiers: {
        high: { bristlesPerSeed: 96 },
        medium: { bristlesPerSeed: 64 }
    },
    camera: {
        fov: 22,
        near: 0.5,
        far: 200,
        target: [0, -0.55, 0],
        frameRadius: 3.5,
        yaw: 0.32,
        pitch: 0.06,
        yawLimit: 1.1,
        pitchLimit: [-0.35, 0.7],
        zoomLimit: [0.55, 1.35],
        returnRate: 0.6,
        followRate: 9,
        dragSpeed: 0.0055,
        keyStep: 0.12
    },
    lens: {
        aperture: 0.42,
        focusBias: 0.45,
        maxBlur: 0.09
    },
    wind: {
        swayAngle: 0.012,
        swayPeriod: 5.3,
        gustPeriod: 13,
        flutter: 0.018
    },
    breath: {
        maxSpeed: 55
    },
    microphone: {
        fftSize: 2048,
        calibrationSeconds: 0.8,
        marginDb: 6,
        startPeakDb: 12,
        peakShare: 0.7,
        rangeDb: [7, 24],
        peakRise: 4,
        band: [150, 4000],
        flatnessWindow: 12,
        noiseGate: [0.42, 0.55],
        sustainSeconds: 0.12,
        floorRise: 0.08,
        attack: 6,
        release: 5
    },
    puff: {
        start: 0.12,
        end: 0.04
    },
    release: {
        gripRange: [0.24, 0.92],
        gripSkew: 1.3,
        leeExposure: 0.8,
        fatigueStart: 0.72,
        fatigueRate: 0.55,
        recovery: 0.06,
        loosenPerPuff: 0.18
    },
    flight: {
        timeScale: 0.3,
        responseTime: 0.035,
        terminalFall: 30,
        tumbleRate: 5,
        exitRadius: 40
    },
    regrow: {
        duration: 2.6,
        stagger: 1.4
    },
    opening: {
        duration: 3.2,
        stagger: 1.6
    },
    caption: {
        headReach: 1.18,
        bareReach: 0.66,
        besideRoom: 300,
        besideMin: 170,
        topMargin: 12,
        gap: 24
    },
    renderer: {
        maxPixelRatio: 2
    }
};
