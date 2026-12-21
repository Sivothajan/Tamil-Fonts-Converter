# Pleias handwritten recognizer

Source: https://huggingface.co/PleIAs/Pleias-OCR-Extended/tree/17a2c610f7c02637e6dddf279b23a0af6ad4d051

The publisher's model card declares the MIT license for Pleias-OCR-Extended. This pack contains its unmodified rec_hw_world.onnx weights and the hw_world vocabulary extracted without reordering from vocabs.json. Tamil is one of the supported world scripts. The converter uses its own existing PaddleOCR detector and greedy CTC decoding; this is not the publisher's full page/router pipeline. The upstream model is experimental; no claim is made about accuracy on diverse Tamil handwriting.
