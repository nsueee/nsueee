/* Same-origin AudioWorkletProcessor for smooth, glitch-free mic capture on phones */
class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      // Copy the frame before transferring so Web Audio can reuse its buffer
      const copy = new Float32Array(input[0]);
      this.port.postMessage(copy, [copy.buffer]);
    }
    return true;
  }
}

registerProcessor('tipoli-pcm-capture', PcmCaptureProcessor);
