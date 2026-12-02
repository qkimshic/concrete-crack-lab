# Third-party components

## Concrete crack segmentation

- Author / repository: samir-mohamed/concrete-crack-segmentation
- Source: https://huggingface.co/samir-mohamed/concrete-crack-segmentation
- Revision: 55b4933b417822f8dda632cca19e391406d0bc7e
- License declared by the source model card: MIT
- Used components: ImprovedUNet architecture and pretrained unet_model_weights.pth
- Modifications: ONNX export, chunked browser loading, output-score inversion and optional classical-mask supplementation

## ONNX Runtime Web 1.20.1

- Source: https://github.com/microsoft/onnxruntime
- Distribution: https://www.npmjs.com/package/onnxruntime-web/v/1.20.1
- License: MIT

Copyright (c) Microsoft Corporation. All rights reserved.

MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## OpenCV.js

Existing OpenCV.js distribution retained from this project.
Source and license: https://github.com/opencv/opencv

## XFeat photo retrieval

- Model: XFeat, Potje et al. (CVPR 2024), https://github.com/verlab/accelerated_features
- ONNX export: https://github.com/Derkai52/XFeat-Lightglue-TRT/blob/main/weights/xfeat_1_800_800.onnx
- License: Apache-2.0. See `models/XFEAT-LICENSE.txt`.
- The ONNX feature extractor runs in the browser. Photo retrieval uses its descriptors and geometric verification.
