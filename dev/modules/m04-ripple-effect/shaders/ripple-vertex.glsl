// M04 Ripple Vertex Shader v3.0
// 沿表面传播模式：passes UV for plane-based radial ring

varying vec2 vUv;

void main() {
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
