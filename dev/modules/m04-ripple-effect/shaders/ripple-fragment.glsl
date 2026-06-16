// M04 Ripple Fragment Shader
// Radial gradient ring with smooth fade-out

varying vec2 vUv;
varying vec3 vPosition;

uniform float uRadius;      // current ripple radius (0~1 normalized)
uniform float uAlpha;       // overall opacity (fades from 1 to 0 over lifetime)
uniform float uRingWidth;   // ring thickness (0.05~0.15)
uniform vec3 uColor;        // ripple color

void main() {
    // Distance from center (UV 0.5, 0.5)
    float dist = length(vUv - 0.5) * 2.0; // normalize to 0~1

    // Ring mask: bright at uRadius, fading on both sides
    float ring = 1.0 - smoothstep(0.0, uRingWidth, abs(dist - uRadius));

    // Edge feather: fade at outer edge
    float edgeFade = 1.0 - smoothstep(uRadius - 0.05, uRadius + 0.1, dist);

    // Inner fade: prevent harsh inner edge
    float innerFade = smoothstep(0.0, 0.02, dist);

    float alpha = ring * edgeFade * innerFade * uAlpha;

    gl_FragColor = vec4(uColor, alpha);
}
