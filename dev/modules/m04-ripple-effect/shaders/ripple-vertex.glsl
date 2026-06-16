// M04 Ripple Vertex Shader
// Mode 0 (沿表面): passes UV for plane-based radial ring
// Mode 1 (全方向): passes world-space normal for sphere latitude mapping

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
}
