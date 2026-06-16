// M04 Ripple Fragment Shader
// Radial gradient ring with smooth fade-out
// Supports two modes via uMode uniform:
//   0 = surface (plane UV-based radial ring)
//   1 = omni (sphere latitude-based ring, viewing from all angles)

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

uniform float uRadius;      // current ripple radius (0~1 normalized)
uniform float uAlpha;       // overall opacity (fades from 1 to 0 over lifetime)
uniform float uRingWidth;   // ring thickness (0.05~0.15)
uniform vec3 uColor;        // ripple color
uniform int uMode;          // 0 = surface (UV), 1 = omni (sphere latitude)
uniform vec3 uCenter;       // world center of ripple (for omni mode)
uniform float uWorldRadius; // current world-space radius (for omni mode)

void main() {
    float dist;
    float edgeFade = 1.0;
    float innerFade = 1.0;

    if (uMode == 0) {
        // ── Mode 0: Plane UV-based radial ring ──
        dist = length(vUv - 0.5) * 2.0; // normalize to 0~1
        edgeFade = 1.0 - smoothstep(uRadius - 0.05, uRadius + 0.1, dist);
        innerFade = smoothstep(0.0, 0.02, dist);
    } else {
        // ── Mode 1: Sphere latitude-based ring ──
        // Distance from ripple center in world space
        float worldDist = length(vWorldPos - uCenter);
        // Normalize to 0~1 based on current world radius
        dist = worldDist / max(uWorldRadius, 0.001);
        // Clamp to visible range
        edgeFade = 1.0 - smoothstep(uRadius - 0.05, uRadius + 0.1, dist);
        innerFade = smoothstep(0.0, 0.02, dist);
    }

    // Ring mask: bright at uRadius, fading on both sides
    float ring = 1.0 - smoothstep(0.0, uRingWidth, abs(dist - uRadius));

    float alpha = ring * edgeFade * innerFade * uAlpha;

    gl_FragColor = vec4(uColor, alpha);
}
