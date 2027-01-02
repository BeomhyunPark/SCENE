import * as ort from "onnxruntime-web/wasm";
import { serve } from "./piece";

serve(ort, "wasm");
