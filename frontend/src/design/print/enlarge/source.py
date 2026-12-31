"""enlarge.onnx를 다시 만든다. 앱과 서버에서는 돌지 않는다.

python -I source.py realesr-general-x4v3.pth realesr-general-wdn-x4v3.pth enlarge.onnx
두 파일은 https://github.com/xinntao/Real-ESRGAN/releases/tag/v0.2.5.0 (BSD-3, LICENSE.Real-ESRGAN).
둘을 반씩 섞어 잡티와 질감의 균형을 맞추고, 무게는 16비트로 적어 크기를 반으로 줄인다. 셈은 32비트 그대로다.
"""
import collections
import io
import pickle
import sys
import zipfile

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper


def load(path):
    archive = zipfile.ZipFile(path)

    def rebuild(storage, offset, size, stride, *_):
        kind = {"FloatStorage": np.float32, "HalfStorage": np.float16}[storage[1]]
        flat = np.frombuffer(archive.read("archive/data/" + storage[2]), dtype=kind)
        return flat[offset : offset + int(np.prod(size))].reshape(size).astype(np.float32)

    class Weights(pickle.Unpickler):
        """무게만 읽는다. 그 밖의 것을 부르려는 파일은 거절한다."""

        def find_class(self, module, name):
            if name == "_rebuild_tensor_v2":
                return rebuild
            if name == "OrderedDict":
                return collections.OrderedDict
            if name.endswith("Storage"):
                return name
            raise pickle.UnpicklingError(f"{module}.{name}")

        def persistent_load(self, pid):
            return pid

    return Weights(io.BytesIO(archive.read("archive/data.pkl"))).load()["params"]


def main(general, denoise, out):
    general, denoise = load(general), load(denoise)
    params = {key: (general[key] + denoise[key]) / 2 for key in general}
    nodes, weights = [], []

    def weight(name, value):
        weights.append(numpy_helper.from_array(value.astype(np.float16), name + "_h"))
        nodes.append(helper.make_node("Cast", [name + "_h"], [name], to=TensorProto.FLOAT))
        return name

    x = "in"
    for i in sorted({int(key.split(".")[1]) for key in params}):
        value = params[f"body.{i}.weight"]
        if value.ndim == 4:
            inputs = [x, weight(f"w{i}", value), weight(f"b{i}", params[f"body.{i}.bias"])]
            nodes.append(helper.make_node("Conv", inputs, [f"x{i}"], kernel_shape=[3, 3], pads=[1] * 4))
        else:
            nodes.append(helper.make_node("PRelu", [x, weight(f"w{i}", value.reshape(-1, 1, 1))], [f"x{i}"]))
        x = f"x{i}"
    nodes.append(helper.make_node("DepthToSpace", [x], ["up"], blocksize=4, mode="CRD"))
    weights.append(numpy_helper.from_array(np.array([1, 1, 4, 4], np.float32), "times"))
    nodes.append(helper.make_node("Resize", ["in", "", "times"], ["base"], mode="nearest", coordinate_transformation_mode="asymmetric", nearest_mode="floor"))
    nodes.append(helper.make_node("Add", ["up", "base"], ["out"]))
    shape = lambda name: helper.make_tensor_value_info(name, TensorProto.FLOAT, [1, 3, None, None])
    model = helper.make_model(helper.make_graph(nodes, "enlarge", [shape("in")], [shape("out")], weights), opset_imports=[helper.make_opsetid("", 18)])
    model.ir_version = 9
    onnx.checker.check_model(model)
    onnx.save(model, out)


if __name__ == "__main__":
    main(*sys.argv[1:])
