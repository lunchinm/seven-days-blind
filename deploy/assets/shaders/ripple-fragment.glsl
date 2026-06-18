// M04 Ripple Fragment Shader v3.0
// UV-based radial ring — 沿表面传播模式
// 波纹从 UV 中心 (0.5, 0.5) 向外扩散，环形渐隐

varying vec2 vUv;

uniform float uRadius;        // current ring radius (0 ~ maxRadius, meters)
uniform float uMaxRadius;     // maximum radius (meters)
uniform float uAlpha;         // overall opacity (fades from 1 to 0 over lifetime)
uniform float uRingWidth;     // ring thickness in world units (meters)
uniform vec3  uColor;         // ripple color
uniform int   uRingCount;     // number of concentric rings (1~2)
uniform float uRingSpacing;   // spacing between rings in world units (meters)

void main() {
    // UV 0~1, center at 0.5 → normalize dist to 0~1
    float uvDist = length(vUv - 0.5) * 2.0;

    // Map uRadius to UV space: uRadius/uMaxRadius gives 0~1 progress
    float normRadius = uRadius / max(uMaxRadius, 0.001);

    // Ring mask in UV-normalized space
    float ringWidthUV = uRingWidth / max(uMaxRadius, 0.001);

    // 基础环
    float ring = 1.0 - smoothstep(0.0, ringWidthUV, abs(uvDist - normRadius));

    // 多重环叠加（双环效果，高强度碰撞）
    float ringTotal = ring;
    if (uRingCount >= 2) {
        float ring2Radius = normRadius - uRingSpacing / max(uMaxRadius, 0.001);
        if (ring2Radius > 0.0) {
            float r2 = 1.0 - smoothstep(0.0, ringWidthUV * 0.8, abs(uvDist - ring2Radius));
            ringTotal += r2 * 0.5;
        }
    }

    // Edge fade: 超出环的区域渐隐
    float edgeFade = 1.0 - smoothstep(normRadius - 0.03, normRadius + 0.08, uvDist);

    // Inner fade: 环内部轻微渐隐
    float innerFade = smoothstep(0.0, 0.02, uvDist);

    float alpha = ringTotal * edgeFade * innerFade * uAlpha;

    // 限制最大 alpha 避免过曝
    alpha = min(alpha, 0.9);

    gl_FragColor = vec4(uColor, alpha);
}
