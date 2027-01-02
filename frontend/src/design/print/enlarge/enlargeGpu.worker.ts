import * as ort from "onnxruntime-web/webgpu";
import { serve } from "./piece";

serve(ort, "webgpu");
