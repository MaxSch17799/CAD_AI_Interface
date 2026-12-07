import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ModelMarkupEditor } from "./ModelMarkupEditor";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  Box,
  RefreshCw,
  Maximize2,
  MousePointer2,
  Eye,
  EyeOff,
  Pencil,
  Ruler,
  Layers,
} from "lucide-react";
import type {
  CadViewport,
  ViewFace,
  ViewEdge,
  FaceProfile,
  Operation,
  ToolResult,
  ViewportMarkupInput,
  ProjectReference,
} from "../../../../packages/shared-types/src";
import { validateViewport } from "../../../../packages/core/src/viewport";

type Pick = { kind: "face"; item: ViewFace } | { kind: "edge"; item: ViewEdge };
type Props = {
  target: string;
  documentId: string;
  enabled: boolean;
  busy: boolean;
  editable: boolean;
  canSketch: boolean;
  assembly?: boolean;
  unavailableReason?: string;
  refreshKey: string;
  run: (op: Operation, args?: Record<string, unknown>) => Promise<ToolResult>;
  clearSelection: () => Promise<void>;
  canPickNative?: boolean;
  saveMarkup: (input: ViewportMarkupInput) => Promise<ProjectReference>;
  attached: (reference: ProjectReference) => void;
};
type Runtime = {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  root: THREE.Group;
  scene: THREE.Scene;
  fit: () => void;
  orient: (normal: THREE.Vector3, up?: THREE.Vector3) => void;
  render: () => void;
};
const v3 = (values: number[]) =>
  new THREE.Vector3(...(values as [number, number, number]));
const n = (value: number) => Math.round(value * 1000) / 1000;

export function CadModelView({
  target,
  documentId,
  enabled,
  busy,
  editable,
  canSketch,
  assembly = false,
  unavailableReason,
  refreshKey,
  run,
  clearSelection,
  canPickNative = false,
  saveMarkup,
  attached,
}: Props) {
  const host = useRef<HTMLDivElement>(null),
    runtime = useRef<Runtime | null>(null),
    latest = useRef({ busy, run });
  latest.current = { busy, run };
  const [mesh, setMesh] = useState<CadViewport>(),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [selecting, setSelecting] = useState(false),
    [selected, setSelected] = useState<Pick>(),
    [selectMode, setSelectMode] = useState<"face" | "edge">("face"),
    [hidden, setHidden] = useState<string[]>([]),
    [tree, setTree] = useState(true),
    [sketching, setSketching] = useState(false),
    [profile, setProfile] = useState<FaceProfile>({
      kind: "circle",
      center: [0, 0],
      diameter: 4,
    }),
    [featureMode, setFeatureMode] = useState<"add" | "cut">("cut"),
    [depth, setDepth] = useState(2),
    [featureName, setFeatureName] = useState("FaceFeature"),
    [edgeSize, setEdgeSize] = useState(1),
    [edgeMode, setEdgeMode] = useState<"fillet" | "chamfer">("fillet"),
    [dimensions, setDimensions] = useState<
      Array<{ name: string; value: number; unit: string; driving?: boolean }>
    >([]),
    [dimension, setDimension] = useState(""),
    [dimensionValue, setDimensionValue] = useState(1),
    [showDimensions, setShowDimensions] = useState(false);
  const [dimensionPage, setDimensionPage] = useState<{
    nextOffset?: number;
    updateStamp: number;
    configuration: string;
    snapshotId?: string;
  }>();
  const [dimensionsLoading, setDimensionsLoading] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; pick?: Pick }>(),
    [capture, setCapture] = useState<ViewportMarkupInput>(),
    [attaching, setAttaching] = useState(false),
    [hovered, setHovered] = useState<string>();
  const menuRef = useRef<HTMLDivElement>(null),
    pickRead = useRef(false),
    pickIntent = useRef(0);
  const dimensionRead = useRef(false);
  const dimensionGeneration = useRef(0);
  const interaction = useRef({
    selected,
    selectMode,
    sketching,
    profile,
    hidden,
    mesh,
    canPickNative,
  });
  interaction.current = {
    selected,
    selectMode,
    sketching,
    profile,
    hidden,
    mesh,
    canPickNative,
  };
  const generation = useRef(0);
  const reading = useRef(false);
  const [measuring, setMeasuring] = useState(false);
  const [measurementPicks, setMeasurementPicks] = useState<ViewFace[]>([]);
  const [measurement, setMeasurement] = useState<{
    angleDegrees: number;
    parallel: boolean;
    separationMm?: number;
    angularToleranceDegrees: number;
  }>();
  async function refresh(detail: "auto" | "detailed" = "auto") {
    if (!enabled || latest.current.busy || reading.current) return;
    reading.current = true;
    const token = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const result = await latest.current.run("get_viewport", { detail });
      if (token !== generation.current) return;
      if (!result.ok)
        throw new Error(result.error?.message ?? "Native preview unavailable.");
      const data = validateViewport(result.data);
      if (data.documentId !== documentId)
        throw new Error("The 3D response belongs to another document.");
      setMesh((old) => {
        if (old?.snapshotId !== data.snapshotId) {
          setSelected(undefined);
          setSketching(false);
          setHidden([]);
          setMeasurementPicks([]);
          setMeasurement(undefined);
        }
        return data;
      });
    } catch (e) {
      if (token === generation.current) {
        setError(String(e instanceof Error ? e.message : e));
        // A failed detailed load must leave the usable lightweight preview on screen.
        if (detail !== "detailed") setMesh(undefined);
        setSelected(undefined);
        setSketching(false);
        setMeasurementPicks([]);
        setMeasurement(undefined);
      }
    } finally {
      reading.current = false;
      if (token === generation.current) setLoading(false);
    }
  }
  useEffect(() => {
    generation.current++;
    setMesh(undefined);
    setSelected(undefined);
    setMenu(undefined);
    setCapture(undefined);
    setSketching(false);
    setDimensions([]);
    setDimensionPage(undefined);
    setDimension("");
    setShowDimensions(false);
    setDimensionsLoading(false);
    dimensionGeneration.current++;
    setMeasuring(false);
    setMeasurementPicks([]);
    setMeasurement(undefined);
    setError("");
    previousTrigger.current = undefined;
    return () => {
      generation.current++;
      dimensionGeneration.current++;
    };
  }, [target]);
  useEffect(() => {
    if (
      mesh &&
      dimensionPage &&
      (mesh.updateStamp !== dimensionPage.updateStamp ||
        (dimensionPage.snapshotId &&
          mesh.snapshotId !== dimensionPage.snapshotId))
    ) {
      setDimensions([]);
      setDimensionPage(undefined);
      setDimension("");
      setShowDimensions(false);
    }
  }, [mesh, dimensionPage]);
  const previousTrigger = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (previousTrigger.current !== refreshKey && enabled && !busy) {
      previousTrigger.current = refreshKey;
      void refresh();
    }
  }, [target, refreshKey, busy, enabled]);
  async function pick(value: Pick | undefined, internal = false) {
    if (latest.current.busy && !internal) return false;
    const token = generation.current;
    const intent = pickIntent.current;
    setError("");
    setSelecting(true);
    setSelected(value);
    setSketching(false);
    if (!value) {
      setMeasurementPicks([]);
      setMeasurement(undefined);
      await clearSelection();
      setSelecting(false);
      return true;
    }
    if (value.item.id.startsWith("view:")) {
      setSelecting(false);
      return true;
    }
    try {
      const r = await latest.current.run("inspect_reference", {
        reference: value.item.id,
      });
      if (token !== generation.current) return false;
      if (intent !== pickIntent.current) {
        setSelected(undefined);
        await clearSelection();
        return false;
      }
      if (!r.ok) {
        setSelected(undefined);
        throw new Error(
          r.error?.message ?? "The native selection is unavailable.",
        );
      }
      if (measuring) {
        if (value.kind !== "face" || !value.item.frame)
          throw new Error(
            "Pick two native planar faces to measure their support planes.",
          );
        if (
          measurementPicks.length === 1 &&
          measurementPicks[0]?.id === value.item.id
        )
          throw new Error(
            "Pick a different planar face for the second measurement reference.",
          );
        const pair =
          measurementPicks.length === 1
            ? [measurementPicks[0]!, value.item]
            : [value.item];
        setMeasurementPicks(pair);
        setMeasurement(undefined);
        if (pair.length === 2) {
          const result = await latest.current.run("measure_references", {
            first: pair[0]!.id,
            second: pair[1]!.id,
          });
          if (token !== generation.current || intent !== pickIntent.current)
            return false;
          if (!result.ok)
            throw new Error(
              result.error?.message ?? "Native plane measurement failed.",
            );
          setMeasurement(result.data as NonNullable<typeof measurement>);
        }
      }
      return true;
    } catch (e) {
      if (token !== generation.current || intent !== pickIntent.current)
        return false;
      setSelected(undefined);
      setError(String(e instanceof Error ? e.message : e));
      return false;
    } finally {
      if (token === generation.current) setSelecting(false);
    }
  }
  async function pickViewport(
    value: Pick | undefined,
    origin: number[],
    direction: number[],
    at?: { x: number; y: number },
  ) {
    if (latest.current.busy || pickRead.current || loading) return;
    pickRead.current = true;
    const token = generation.current;
    const intent = pickIntent.current;
    setMenu(undefined);
    try {
      if (mesh?.detail === "overview" && value) {
        if (selectMode !== "face" || !canPickNative)
          throw new Error(
            "Load detailed geometry for edge picking. Exact native faces can be picked directly in Faces mode.",
          );
        setSelected(undefined);
        setSelecting(true);
        setError("");
        const result = await latest.current.run("pick_face", {
          snapshotId: mesh.snapshotId,
          origin,
          direction,
        });
        if (token !== generation.current || intent !== pickIntent.current)
          return;
        if (!result.ok)
          throw new Error(
            result.error?.message ?? "Native face picking failed.",
          );
        const data = result.data as {
          snapshotId: string;
          face: ViewFace | null;
        };
        if (data.snapshotId !== mesh.snapshotId)
          throw new Error(
            "The returned pick belongs to another preview. Refresh and pick again.",
          );
        if (data.face) {
          const scene = validateViewport({
            ...mesh,
            faces: [data.face],
            edges: [],
            bodies: [
              {
                id: data.face.bodyId,
                label: "Picked body",
                faceIds: [data.face.id],
                edgeIds: [],
              },
            ],
            triangleCount: data.face.positions.length / 9,
          });
          value = { kind: "face", item: scene.faces[0]! };
        } else value = undefined;
      }
      const verified = await pick(value, true);
      if (
        token === generation.current &&
        intent === pickIntent.current &&
        at &&
        verified
      )
        setMenu({ ...at, pick: value });
    } catch (e) {
      if (token === generation.current) {
        setSelected(undefined);
        setError(e instanceof Error ? e.message : String(e));
        await clearSelection();
      }
    } finally {
      pickRead.current = false;
      if (token === generation.current) setSelecting(false);
    }
  }
  const viewportPickCallback = useRef(pickViewport);
  viewportPickCallback.current = pickViewport;
  const pickCallback = useRef(pick);
  pickCallback.current = pick;
  useEffect(() => {
    if (!host.current || !enabled) return;
    const container = host.current;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setError(
        "3D graphics could not start. Enable a working graphics driver, then reopen the app.",
      );
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setClearColor(0x151d27);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute(
      "aria-label",
      "Interactive native CAD model",
    );
    renderer.domElement.setAttribute("role", "img");
    renderer.domElement.tabIndex = 0;
    container.appendChild(renderer.domElement);
    const scene = new THREE.Scene(),
      camera = new THREE.PerspectiveCamera(35, 1, 0.01, 10000000);
    camera.up.set(0, 0, 1);
    camera.position.set(45, -60, 45);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.screenSpacePanning = true;
    const root = new THREE.Group();
    scene.add(root);
    scene.add(new THREE.HemisphereLight(0xdce9ff, 0x344044, 2.1));
    const light = new THREE.DirectionalLight(0xffffff, 3);
    light.position.set(1, -2, 3);
    scene.add(light);
    scene.add(new THREE.AmbientLight(0xffffff, 0.35));
    const axes = new THREE.AxesHelper(1);
    scene.add(axes);
    let box = new THREE.Box3(),
      center = new THREE.Vector3(),
      radius = 10;
    let alive = true;
    const render = () => {
      if (!alive) return;
      light.position.copy(camera.position);
      renderer.render(scene, camera);
    };
    const fit = () => {
      box.setFromObject(root);
      if (box.isEmpty()) return;
      box.getCenter(center);
      radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.01);
      const distance =
        (radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) *
        Math.max(1, 1 / camera.aspect) *
        1.18;
      camera.position
        .copy(center)
        .add(
          new THREE.Vector3(1, -1, 0.8).normalize().multiplyScalar(distance),
        );
      camera.up.set(0, 0, 1);
      controls.target.copy(center);
      camera.near = Math.max(radius / 10000, 0.00001);
      camera.far = radius * 1000;
      camera.updateProjectionMatrix();
      controls.minDistance = Math.max(radius / 10000, 0.00001);
      controls.maxDistance = radius * 100;
      axes.scale.setScalar(radius * 0.35);
      axes.position.copy(box.min).addScalar(-radius * 0.15);
      controls.update();
      render();
    };
    const orient = (normal: THREE.Vector3, up = new THREE.Vector3(0, 0, 1)) => {
      const distance = camera.position.distanceTo(controls.target);
      camera.up.copy(
        Math.abs(normal.dot(up)) > 0.999 ? new THREE.Vector3(0, 1, 0) : up,
      );
      camera.position
        .copy(controls.target)
        .add(normal.clone().normalize().multiplyScalar(distance));
      camera.updateProjectionMatrix();
      controls.update();
      render();
    };
    runtime.current = {
      renderer,
      camera,
      controls,
      root,
      scene,
      fit,
      orient,
      render,
    };
    const resize = new ResizeObserver(() => {
      const width = container.clientWidth,
        height = container.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      render();
    });
    resize.observe(container);
    controls.addEventListener("change", render);
    const raycaster = new THREE.Raycaster(),
      pointer = new THREE.Vector2();
    let down: [number, number] | undefined;
    let start: [number, number] | undefined;
    function ray(event: PointerEvent) {
      const r = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((event.clientX - r.left) / r.width) * 2 - 1,
        -((event.clientY - r.top) / r.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
      raycaster.params.Line!.threshold =
        ((camera.position.distanceTo(controls.target) *
          Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) /
          Math.max(r.height, 1)) *
        7;
    }
    function sketchPoint(event: PointerEvent): [number, number] | undefined {
      const picked = interaction.current.selected;
      if (picked?.kind !== "face" || !picked.item.frame) return;
      ray(event);
      const f = picked.item.frame,
        origin = v3(f.origin),
        p = raycaster.ray.intersectPlane(
          new THREE.Plane().setFromNormalAndCoplanarPoint(v3(f.normal), origin),
          new THREE.Vector3(),
        );
      if (!p) return;
      const local = p.sub(origin);
      return [n(local.dot(v3(f.u))), n(local.dot(v3(f.v)))];
    }
    const onDown = (event: PointerEvent) => {
      pickIntent.current++;
      setMenu(undefined);
      down = [event.clientX, event.clientY];
      if (
        interaction.current.sketching &&
        event.button === 0 &&
        !latest.current.busy
      ) {
        start = sketchPoint(event);
        renderer.domElement.setPointerCapture(event.pointerId);
      }
    };
    const updateDraw = (event: PointerEvent) => {
      if (!start || !interaction.current.sketching) return;
      const end = sketchPoint(event);
      if (!end) return;
      const origin = start;
      setProfile((p) =>
        p.kind === "circle"
          ? {
              kind: "circle",
              center: origin,
              diameter: n(
                Math.max(
                  0.01,
                  2 * Math.hypot(end[0] - origin[0], end[1] - origin[1]),
                ),
              ),
            }
          : { kind: "rectangle", corner1: origin, corner2: end },
      );
    };
    const onUp = (event: PointerEvent) => {
      if (start) {
        updateDraw(event);
        start = undefined;
        return;
      }
      if (
        !down ||
        Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5 ||
        ![0, 2].includes(event.button) ||
        latest.current.busy ||
        interaction.current.sketching
      )
        return;
      ray(event);
      const mode = interaction.current.selectMode,
        hits = raycaster
          .intersectObjects(root.children, true)
          .filter(
            (hit) =>
              hit.object.visible &&
              hit.object.userData.kind === mode &&
              hit.object.parent?.visible !== false,
          );
      const surface =
        mode === "edge"
          ? raycaster
              .intersectObjects(root.children, true)
              .find(
                (hit) =>
                  hit.object.visible && hit.object.userData.kind === "face",
              )
          : undefined;
      const hit = hits.find(
        (hit) =>
          !surface ||
          hit.distance <=
            surface.distance + (raycaster.params.Line!.threshold ?? 0) * 2,
      );
      void viewportPickCallback.current(
        hit
          ? ({ kind: mode, item: hit.object.userData.item } as Pick)
          : undefined,
        raycaster.ray.origin.toArray(),
        raycaster.ray.direction.toArray(),
        event.button === 2 ? { x: event.clientX, y: event.clientY } : undefined,
      );
      down = undefined;
    };
    const hover = (event: PointerEvent) => {
      updateDraw(event);
      if (event.buttons || interaction.current.sketching) return;
      ray(event);
      const hit = raycaster
        .intersectObjects(root.children, true)
        .find(
          (h) =>
            h.object.visible &&
            h.object.userData.kind === interaction.current.selectMode &&
            !h.object.userData.item?.id.startsWith("view:"),
        );
      setHovered(hit?.object.userData.item?.id);
    };
    const contextMenu = (event: Event) => event.preventDefault();
    const cancelPointer = () => {
      pickIntent.current++;
      down = undefined;
      start = undefined;
      setHovered(undefined);
    };
    const leavePointer = () => setHovered(undefined);
    const invalidatePick = () => {
      pickIntent.current++;
      setMenu(undefined);
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointermove", hover);
    renderer.domElement.addEventListener("pointerup", onUp);
    renderer.domElement.addEventListener("contextmenu", contextMenu);
    renderer.domElement.addEventListener("pointercancel", cancelPointer);
    renderer.domElement.addEventListener("pointerleave", leavePointer);
    renderer.domElement.addEventListener("wheel", invalidatePick, {
      passive: true,
    });
    controls.addEventListener("change", invalidatePick);
    window.addEventListener("resize", invalidatePick);
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        invalidatePick();
        setSelected(undefined);
        setSketching(false);
        event.preventDefault();
        void clearSelection();
      }
      if (latest.current.busy) return;
      if (event.key.toLowerCase() === "f") fit();
      if (
        (event.shiftKey && event.key === "F10") ||
        event.key === "ContextMenu"
      ) {
        event.preventDefault();
        const r = renderer.domElement.getBoundingClientRect();
        setMenu({
          x: r.left + r.width / 2,
          y: r.top + r.height / 2,
          pick: interaction.current.selected,
        });
      }
    };
    renderer.domElement.addEventListener("keydown", keydown);
    const contextLost = (event: Event) => {
      event.preventDefault();
      setError(
        "The graphics context was lost. Reopen the app to restore the 3D view.",
      );
    };
    renderer.domElement.addEventListener("webglcontextlost", contextLost);
    render();
    return () => {
      alive = false;
      resize.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointermove", hover);
      renderer.domElement.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("contextmenu", contextMenu);
      renderer.domElement.removeEventListener("pointercancel", cancelPointer);
      renderer.domElement.removeEventListener("pointerleave", leavePointer);
      renderer.domElement.removeEventListener("wheel", invalidatePick);
      controls.removeEventListener("change", invalidatePick);
      window.removeEventListener("resize", invalidatePick);
      renderer.domElement.removeEventListener("keydown", keydown);
      renderer.domElement.removeEventListener("webglcontextlost", contextLost);
      scene.traverse((o) => {
        const item = o as THREE.Mesh;
        if (item.geometry) item.geometry.dispose();
        const materials = Array.isArray(item.material)
          ? item.material
          : [item.material];
        materials.forEach((m) => m?.dispose());
      });
      renderer.dispose();
      container.removeChild(renderer.domElement);
      runtime.current = null;
    };
  }, [enabled]);
  useEffect(() => {
    const rt = runtime.current;
    if (!rt) return;
    while (rt.root.children.length) {
      const object = rt.root.children.pop() as THREE.Mesh;
      object.geometry?.dispose();
      (object.material as THREE.Material)?.dispose();
    }
    for (const face of mesh?.faces ?? []) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(face.positions, 3),
      );
      if (face.normals)
        geo.setAttribute(
          "normal",
          new THREE.Float32BufferAttribute(face.normals, 3),
        );
      else geo.computeVertexNormals();
      const obj = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          color: 0x9caec0,
          metalness: 0.25,
          roughness: 0.48,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
        }),
      );
      obj.userData = { kind: "face", item: face };
      rt.root.add(obj);
    }
    for (const edge of mesh?.edges ?? []) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(edge.points, 3),
      );
      const obj = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({ color: 0x243546 }),
      );
      obj.userData = { kind: "edge", item: edge };
      rt.root.add(obj);
    }
    rt.fit();
    rt.render();
  }, [mesh?.snapshotId]);
  useEffect(() => {
    const rt = runtime.current;
    if (
      !rt ||
      mesh?.detail !== "overview" ||
      selected?.kind !== "face" ||
      selected.item.id.startsWith("view:")
    )
      return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(selected.item.positions, 3),
    );
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x439c87,
      emissive: 0x0d493b,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const overlay = new THREE.Mesh(geo, mat);
    overlay.userData = { kind: "face", item: selected.item };
    rt.root.add(overlay);
    rt.render();
    return () => {
      rt.root.remove(overlay);
      geo.dispose();
      mat.dispose();
      rt.render();
    };
  }, [selected, mesh?.snapshotId]);
  useEffect(() => {
    const rt = runtime.current;
    if (!rt) return;
    for (const object of rt.root.children) {
      const item = object as THREE.Mesh,
        chosen = item.userData.item?.id === selected?.item.id;
      const firstMeasured =
        measuring && measurementPicks[0]?.id === item.userData.item?.id;
      item.visible =
        !hidden.includes(item.userData.item?.bodyId) &&
        !(mesh?.detail === "overview" && hidden.includes("body:overview"));
      const mat = item.material as THREE.MeshStandardMaterial;
      mat.color?.setHex(
        chosen
          ? 0x439c87
          : item.userData.item?.id === hovered
            ? 0xb9dcec
            : firstMeasured
              ? 0xd7ac61
              : item.userData.kind === "face"
                ? 0x9caec0
                : 0x243546,
      );
      if (item.userData.kind === "face")
        mat.emissive?.setHex(chosen ? 0x0d493b : 0);
    }
    rt.controls.enableRotate = !sketching;
    rt.renderer.domElement.style.cursor = sketching
      ? "crosshair"
      : hovered
        ? "pointer"
        : "grab";
    rt.render();
  }, [selected, hidden, sketching, mesh, measuring, measurementPicks, hovered]);
  useEffect(() => {
    const rt = runtime.current,
      picked = selected;
    if (!rt || !sketching || picked?.kind !== "face" || !picked.item.frame)
      return;
    const frame = picked.item.frame;
    rt.controls.target.copy(v3(frame.origin));
    rt.orient(v3(frame.normal), v3(frame.v));
  }, [sketching]);
  useEffect(() => {
    const rt = runtime.current,
      face = selected?.kind === "face" ? selected.item : undefined;
    if (!rt || !sketching || !face?.frame) return;
    const frame = face.frame;
    const points: THREE.Vector3[] = [];
    const world = (x: number, y: number) =>
      v3(frame.origin)
        .addScaledVector(v3(frame.u), x)
        .addScaledVector(v3(frame.v), y)
        .addScaledVector(v3(frame.normal), 0.005);
    if (profile.kind === "circle") {
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        points.push(
          world(
            profile.center[0] + (Math.cos(a) * profile.diameter) / 2,
            profile.center[1] + (Math.sin(a) * profile.diameter) / 2,
          ),
        );
      }
    } else {
      const [a, b] = [profile.corner1, profile.corner2];
      for (const p of [
        [a[0], a[1]],
        [b[0], a[1]],
        [b[0], b[1]],
        [a[0], b[1]],
        [a[0], a[1]],
      ])
        points.push(world(p[0]!, p[1]!));
    }
    const outline = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({ color: 0xffc46a, depthTest: false }),
    );
    outline.renderOrder = 10;
    rt.scene.add(outline);
    rt.render();
    return () => {
      rt.scene.remove(outline);
      outline.geometry.dispose();
      outline.material.dispose();
      rt.render();
    };
  }, [profile, sketching, selected]);
  async function execute(op: Operation, args: Record<string, unknown>) {
    setError("");
    try {
      const r = await latest.current.run(op, args);
      if (
        !r.ok &&
        r.error?.code !== "DECLINED" &&
        r.error?.code !== "CHANGES_REQUESTED"
      )
        throw new Error(r.error?.message ?? "CAD operation failed.");
      if (r.ok) {
        setSketching(false);
        setSelected(undefined);
        await refresh();
      }
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    }
  }
  async function readDimensions() {
    setShowDimensions((v) => !v);
    if (showDimensions || busy) return;
    await readDimensionPage();
  }
  async function readDimensionPage(append = false) {
    if (dimensionRead.current || latest.current.busy) return;
    dimensionRead.current = true;
    const token = dimensionGeneration.current;
    setDimensionsLoading(true);
    try {
      const r = await latest.current.run("inspect_geometry", {
        kind: "dimensions",
        ...(append && dimensionPage?.nextOffset !== undefined
          ? {
              offset: dimensionPage.nextOffset,
              updateStamp: dimensionPage.updateStamp,
              configuration: dimensionPage.configuration,
            }
          : {}),
      });
      if (token !== dimensionGeneration.current) return;
      if (!r.ok) throw new Error(r.error?.message);
      const page = r.data as {
        dimensions?: typeof dimensions;
        hasMore?: boolean;
        nextOffset?: number;
        updateStamp: number;
        configuration: string;
      };
      setDimensions((old) =>
        append ? [...old, ...(page.dimensions ?? [])] : (page.dimensions ?? []),
      );
      setDimensionPage({
        updateStamp: page.updateStamp,
        configuration: page.configuration,
        snapshotId: mesh?.snapshotId,
        nextOffset: page.hasMore ? page.nextOffset : undefined,
      });
    } catch (e) {
      if (token === dimensionGeneration.current) {
        setError(String(e));
        setDimensions([]);
        setDimensionPage(undefined);
        setDimension("");
      }
    } finally {
      dimensionRead.current = false;
      if (token === dimensionGeneration.current) setDimensionsLoading(false);
    }
  }
  const activeDimension = dimensions.find((d) => d.name === dimension),
    face = selected?.kind === "face" ? selected.item : undefined;
  const bodyCount = face?.solidBodyCount ?? mesh?.bodies.length ?? 0;
  function beginSketch() {
    setMenu(undefined);
    setMeasuring(false);
    setProfile({ kind: "circle", center: [0, 0], diameter: 4 });
    setFeatureName("FaceFeature" + Date.now().toString().slice(-5));
    setSketching(true);
  }
  function capturedView(value?: Pick): ViewportMarkupInput {
    const rt = runtime.current;
    if (!rt || !mesh)
      throw new Error("Refresh the native view before capturing it.");
    if (rt.renderer.getContext().isContextLost())
      throw new Error(
        "The 3D graphics context is unavailable. Reopen the view before capturing it.",
      );
    rt.render();
    const canvas = document.createElement("canvas"),
      source = rt.renderer.domElement;
    const scale = Math.min(1, 2000 / Math.max(source.width, source.height));
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    canvas
      .getContext("2d")!
      .drawImage(source, 0, 0, canvas.width, canvas.height);
    return {
      snapshotId: mesh.snapshotId,
      reference:
        value && /^(face|edge):/.test(value.item.id)
          ? value.item.id
          : undefined,
      pngDataUrl: canvas.toDataURL("image/png"),
      note: "",
      camera: {
        position: rt.camera.position.toArray(),
        target: rt.controls.target.toArray(),
        up: rt.camera.up.toArray(),
        fov: rt.camera.fov,
      },
    };
  }
  function annotate(value?: Pick) {
    setMenu(undefined);
    try {
      setCapture(capturedView(value));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  async function referencePick(value: Pick) {
    if (attaching || busy || selecting) return;
    const token = generation.current;
    setMenu(undefined);
    setAttaching(true);
    setError("");
    try {
      const asset = await saveMarkup(capturedView(value));
      if (token === generation.current) attached(asset);
    } catch (e) {
      if (token === generation.current)
        setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (token === generation.current) setAttaching(false);
    }
  }
  useEffect(() => {
    setMenu(undefined);
  }, [mesh?.snapshotId]);
  useEffect(() => {
    if (!menu) return;
    menuRef.current
      ?.querySelector<HTMLButtonElement>("button:not(:disabled)")
      ?.focus();
    const dismiss = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(undefined);
    };
    const resize = () => setMenu(undefined);
    document.addEventListener("pointerdown", dismiss);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("resize", resize);
    };
  }, [menu]);
  return (
    <section className="cad-model-panel" aria-label="Native 3D workspace">
      <div className="cad-view-toolbar">
        <strong>
          <Box size={15} /> Model
        </strong>
        <span className="view-local">Local native geometry</span>
        <div className="view-actions">
          <button
            onClick={() => void refresh()}
            disabled={!enabled || busy}
            title="Refresh native 3D geometry"
            aria-label="Refresh 3D view"
          >
            <RefreshCw size={14} className={loading ? "spinning" : ""} />
          </button>
          <button
            onClick={() => runtime.current?.fit()}
            disabled={!mesh}
            aria-label="Fit model"
          >
            <Maximize2 size={14} />
          </button>
          <button
            onClick={() => setTree(!tree)}
            aria-pressed={tree}
            aria-label="Toggle model tree"
          >
            <Layers size={14} />
          </button>
        </div>
      </div>
      <div className="cad-view-controls">
        <button
          className={selectMode === "face" ? "active" : ""}
          onClick={() => {
            setSelectMode("face");
            setSketching(false);
            setMeasuring(false);
          }}
        >
          <MousePointer2 size={12} /> Faces
        </button>
        <button
          className={selectMode === "edge" ? "active" : ""}
          onClick={() => {
            setSelectMode("edge");
            setSketching(false);
            setMeasuring(false);
            if (mesh?.detail === "overview") void refresh("detailed");
          }}
        >
          Edges
        </button>
        <span className="view-divider" />
        <button onClick={() => runtime.current?.fit()} disabled={!mesh}>
          Iso
        </button>
        <button
          onClick={() =>
            runtime.current?.orient(
              new THREE.Vector3(0, 0, 1),
              new THREE.Vector3(0, 1, 0),
            )
          }
          disabled={!mesh}
        >
          Top
        </button>
        <button
          onClick={() => runtime.current?.orient(new THREE.Vector3(0, -1, 0))}
          disabled={!mesh}
        >
          Front
        </button>
        <button
          onClick={() => runtime.current?.orient(new THREE.Vector3(1, 0, 0))}
          disabled={!mesh}
        >
          Right
        </button>
        <button
          onClick={() => void readDimensions()}
          disabled={!enabled || busy}
        >
          <Ruler size={12} /> Dimensions
        </button>
        <button
          disabled={!mesh || busy || selecting || attaching || sketching}
          onClick={() => annotate(selected)}
        >
          <Pencil size={12} /> Annotate view
        </button>
        <button
          className={measuring ? "active" : ""}
          disabled={
            !mesh ||
            busy ||
            selecting ||
            assembly ||
            (mesh.detail === "overview" && !canPickNative)
          }
          aria-pressed={measuring}
          onClick={() => {
            setMeasuring((v) => !v);
            setMeasurementPicks([]);
            setMeasurement(undefined);
            setSketching(false);
            setSelectMode("face");
          }}
        >
          <Ruler size={12} /> Measure faces
        </button>
      </div>
      <div className="cad-view-stage">
        {mesh?.detail === "overview" && (
          <div className="preview-detail">
            <span>
              Lightweight preview · click or right-click a face to select it
              natively
            </span>
            <button
              disabled={busy || loading}
              onClick={() => void refresh("detailed")}
            >
              Load detailed geometry
            </button>
          </div>
        )}
        {tree && mesh && (
          <div className="cad-body-tree" aria-label="Model body tree">
            <small>SOLID BODIES</small>
            {mesh.bodies.map((body) => (
              <div key={body.id} className="cad-body-row">
                <button
                  onClick={() =>
                    setHidden((h) =>
                      h.includes(body.id)
                        ? h.filter((id) => id !== body.id)
                        : [...h, body.id],
                    )
                  }
                  aria-label={`${hidden.includes(body.id) ? "Show" : "Hide"} ${body.label}`}
                >
                  {hidden.includes(body.id) ? (
                    <EyeOff size={12} />
                  ) : (
                    <Eye size={12} />
                  )}
                </button>
                <span>
                  {body.label}
                  <small>
                    {mesh.detail === "overview"
                      ? "Combined display mesh"
                      : `${body.faceIds.length} faces`}
                  </small>
                </span>
                <button
                  className="text-button"
                  onClick={() =>
                    setHidden(
                      mesh.bodies
                        .filter((b) => b.id !== body.id)
                        .map((b) => b.id),
                    )
                  }
                >
                  Isolate
                </button>
              </div>
            ))}
            {hidden.length > 0 && (
              <button className="text-button" onClick={() => setHidden([])}>
                Show all bodies
              </button>
            )}
            <small className="tree-feature-title">NATIVE FEATURES</small>
            {[...new Set(mesh.faces.map((f) => f.feature).filter(Boolean))].map(
              (name) => (
                <button
                  key={name}
                  className="cad-feature-pick"
                  onClick={() =>
                    void pick({
                      kind: "face",
                      item: mesh.faces.find((f) => f.feature === name)!,
                    })
                  }
                >
                  {name}
                </button>
              ),
            )}
          </div>
        )}
        <div
          ref={host}
          className="cad-canvas-host"
          data-snapshot={mesh?.snapshotId}
          data-triangles={mesh?.triangleCount}
        />
        {!mesh && (
          <div className="cad-view-empty">
            <Box size={32} />
            <strong>
              {loading
                ? "Reading native geometry…"
                : enabled
                  ? "Native model preview"
                  : "Your model will appear here"}
            </strong>
            <p>
              {loading
                ? "Tessellating the selected part for local viewing."
                : enabled
                  ? "Refresh the 3D view to read the selected part."
                  : (unavailableReason ??
                    "Select an open part, or create one in the conversation below.")}
            </p>
          </div>
        )}
        {mesh && (
          <div className="cad-view-caption">
            {sketching
              ? "Drag on the face to draw. Numeric values remain editable."
              : "Click to select · right-click for actions · drag to orbit · scroll to zoom · right-drag to pan"}
            <span>
              {mesh.detail === "overview"
                ? "Native face picking"
                : `${mesh.faces.length} faces`}{" "}
              · {mesh.triangleCount.toLocaleString()} triangles · mm
            </span>
          </div>
        )}
        {loading && mesh && (
          <div className="cad-view-loading">Updating native geometry…</div>
        )}
        {(selecting || attaching) && (
          <div className="cad-view-loading" role="status">
            {attaching
              ? "Attaching model reference…"
              : "Resolving native face…"}
          </div>
        )}
      </div>
      {error && (
        <p className="cad-view-error" role="alert">
          {error}
        </p>
      )}
      {!!mesh?.warnings.length && (
        <p className="cad-view-warning">{mesh.warnings.join(" ")}</p>
      )}
      {measuring && (
        <div
          className="plane-measurement"
          aria-label="Native plane measurement"
        >
          <strong>
            {measurementPicks.length < 2
              ? `Select ${measurementPicks.length ? "a second" : "a first"} planar face`
              : "Native plane measurement"}
          </strong>
          {measurement && (
            <dl>
              <dt>Angle between planes</dt>
              <dd>{measurement.angleDegrees.toFixed(4)}°</dd>
              <dt>Support-plane offset</dt>
              <dd>
                {measurement.parallel
                  ? `${measurement.separationMm?.toFixed(4)} mm`
                  : "Unavailable — planes intersect"}
              </dd>
            </dl>
          )}
          <span>{measurementPicks.map((p) => p.label).join(" ↔ ")}</span>
          <small>
            Two planar faces · native geometry · parallel tolerance 0.000001°.
            Support-plane offset is not minimum face distance or inferred wall
            thickness.
          </small>
        </div>
      )}
      {selected && (
        <div className="cad-selection-strip">
          <strong>{selected.item.label}</strong>
          <span>
            {selected.kind === "face"
              ? `${selected.item.kind} · ${n(selected.item.areaMm2)} mm²${selected.item.feature ? " · " + selected.item.feature : ""}`
              : `Length ${n(selected.item.lengthMm ?? 0)} mm`}
          </span>
          {!selected.item.id.startsWith("view:") && (
            <button
              disabled={busy || selecting || attaching}
              onClick={() => void referencePick(selected)}
            >
              Reference {selected.kind} in prompt
            </button>
          )}
          <button
            disabled={busy || selecting || attaching || sketching}
            onClick={() => annotate(selected)}
          >
            Draw instructions
          </button>
          <button
            disabled={busy || selecting}
            onClick={() => {
              setSelected(undefined);
              setSketching(false);
              setMeasurementPicks([]);
              setMeasurement(undefined);
              void clearSelection();
            }}
          >
            Clear
          </button>
          {face?.frame && !measuring && canSketch && bodyCount === 1 && (
            <button
              className="accent"
              disabled={!editable || busy || selecting}
              onClick={() => (sketching ? setSketching(false) : beginSketch())}
            >
              <Pencil size={12} />
              {sketching ? "Close sketch preview" : "Sketch on face"}
            </button>
          )}
        </div>
      )}
      {face && !face.frame && (
        <p className="cad-view-warning">
          This native face is curved. Planar sketch attachment is unavailable.
        </p>
      )}
      {face && canSketch && mesh && bodyCount > 1 && (
        <p className="cad-view-warning">
          Face features currently require a single solid body. Explicit
          multi-body scope is not available yet.
        </p>
      )}
      {selected && !editable && (
        <p className="cad-view-warning">
          {assembly
            ? "Assembly geometry is view only. Component movement and mate editing are not implemented yet."
            : "Inspect this part freely. Make an editable project copy in Model details before applying features."}
        </p>
      )}
      {sketching && face?.frame && (
        <div className="face-feature-editor" aria-label="Planar face sketch">
          <div className="feature-editor-heading">
            <strong>Sketch preview</strong>
            <span>Not yet applied · origin at face centre · mm</span>
          </div>
          <div className="face-feature-fields">
            <label>
              Profile
              <select
                aria-label="Sketch profile"
                value={profile.kind}
                onChange={(e) =>
                  setProfile(
                    e.target.value === "circle"
                      ? { kind: "circle", center: [0, 0], diameter: 4 }
                      : {
                          kind: "rectangle",
                          corner1: [-2, -2],
                          corner2: [2, 2],
                        },
                  )
                }
              >
                <option value="circle">Circle</option>
                <option value="rectangle">Rectangle</option>
              </select>
            </label>
            <label>
              Feature
              <select
                aria-label="Face feature mode"
                value={featureMode}
                onChange={(e) =>
                  setFeatureMode(e.target.value as "add" | "cut")
                }
              >
                <option value="cut">Cut material</option>
                <option value="add">Add material</option>
              </select>
            </label>
            <label>
              Depth
              <input
                aria-label="Face feature depth"
                type="number"
                min="0.001"
                max="10000"
                step="0.5"
                value={depth}
                onChange={(e) => setDepth(Number(e.target.value))}
              />
            </label>
            {profile.kind === "circle" ? (
              <>
                <label>
                  Centre X
                  <input
                    aria-label="Circle centre X"
                    type="number"
                    value={profile.center[0]}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        center: [Number(e.target.value), profile.center[1]],
                      })
                    }
                  />
                </label>
                <label>
                  Centre Y
                  <input
                    aria-label="Circle centre Y"
                    type="number"
                    value={profile.center[1]}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        center: [profile.center[0], Number(e.target.value)],
                      })
                    }
                  />
                </label>
                <label>
                  Diameter
                  <input
                    aria-label="Circle diameter"
                    type="number"
                    min="0.001"
                    value={profile.diameter}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        diameter: Number(e.target.value),
                      })
                    }
                  />
                </label>
              </>
            ) : (
              (["corner1", "corner2"] as const).flatMap((key, i) =>
                [0, 1].map((axis) => (
                  <label key={key + axis}>
                    Corner {i + 1} {axis ? "Y" : "X"}
                    <input
                      aria-label={`Rectangle corner ${i + 1} ${axis ? "Y" : "X"}`}
                      type="number"
                      value={profile[key][axis]}
                      onChange={(e) => {
                        const pair = [...profile[key]] as [number, number];
                        pair[axis] = Number(e.target.value);
                        setProfile({ ...profile, [key]: pair });
                      }}
                    />
                  </label>
                )),
              )
            )}
            <label className="feature-name">
              Name
              <input
                aria-label="Face feature name"
                value={featureName}
                maxLength={80}
                onChange={(e) => setFeatureName(e.target.value)}
              />
            </label>
            <button
              className="accent"
              disabled={
                busy || !editable || !Number.isFinite(depth) || depth <= 0
              }
              onClick={() =>
                void execute("sketch_face", {
                  reference: face.id,
                  name: featureName,
                  mode: featureMode,
                  depth,
                  profile,
                })
              }
            >
              Review face feature
            </button>
          </div>
        </div>
      )}
      {selected?.kind === "edge" && editable && (
        <div className="edge-feature-editor">
          <select
            aria-label="Edge feature"
            value={edgeMode}
            onChange={(e) =>
              setEdgeMode(e.target.value as "fillet" | "chamfer")
            }
          >
            <option value="fillet">Fillet</option>
            <option value="chamfer">Chamfer</option>
          </select>
          <label>
            {edgeMode === "fillet" ? "Radius" : "Distance"} (mm)
            <input
              type="number"
              aria-label="Edge feature size"
              value={edgeSize}
              min="0.001"
              onChange={(e) => setEdgeSize(Number(e.target.value))}
            />
          </label>
          <button
            disabled={busy || edgeSize <= 0}
            onClick={() =>
              void execute("modify_part", {
                steps: [
                  {
                    action: edgeMode,
                    name: "SelectedEdge" + Date.now().toString().slice(-5),
                    ...(edgeMode === "fillet"
                      ? { radius: edgeSize }
                      : { distance: edgeSize }),
                    edges: selected.item.id,
                  },
                ],
              })
            }
          >
            Review edge feature
          </button>
        </div>
      )}
      {showDimensions && (
        <div className="native-dimension-editor">
          <strong>Native dimensions</strong>
          {dimensionsLoading && (
            <span role="status">Reading native dimensions…</span>
          )}
          {dimensions.length ? (
            <>
              <select
                aria-label="Native dimension"
                value={dimension}
                onChange={(e) => {
                  const d = dimensions.find((d) => d.name === e.target.value);
                  setDimension(e.target.value);
                  setDimensionValue(d?.value ?? 1);
                }}
              >
                <option value="">Choose a driving length…</option>
                {dimensions.map((d) => (
                  <option
                    key={d.name}
                    value={d.name}
                    disabled={d.unit !== "mm" || d.driving === false}
                  >
                    {d.name} = {n(d.value)} {d.unit}
                  </option>
                ))}
              </select>
              <input
                aria-label="Native dimension value"
                type="number"
                value={dimensionValue}
                min="0.001"
                onChange={(e) => setDimensionValue(Number(e.target.value))}
              />
              <button
                disabled={
                  busy || !editable || !activeDimension || dimensionValue <= 0
                }
                onClick={() =>
                  void execute("modify_part", {
                    steps: [
                      { action: "dimension", dimension, value: dimensionValue },
                    ],
                  })
                }
              >
                Review dimension edit
              </button>
            </>
          ) : !dimensionsLoading ? (
            <span>No editable dimensions were returned for this part.</span>
          ) : null}
          {dimensions.length > 0 && (
            <span>{dimensions.length} dimensions loaded</span>
          )}
          {dimensionPage?.nextOffset !== undefined && (
            <button
              disabled={busy || dimensionsLoading}
              onClick={() => void readDimensionPage(true)}
            >
              Load more dimensions
            </button>
          )}
        </div>
      )}
      {menu &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Geometry actions"
            className="geometry-menu"
            style={{
              left: Math.max(8, Math.min(menu.x, window.innerWidth - 268)),
              top: Math.max(8, Math.min(menu.y, window.innerHeight - 340)),
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setMenu(undefined);
                runtime.current?.renderer.domElement.focus();
              }
              if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
                e.preventDefault();
                const items = [
                  ...e.currentTarget.querySelectorAll<HTMLButtonElement>(
                    "button:not(:disabled)",
                  ),
                ];
                const i = items.indexOf(
                  document.activeElement as HTMLButtonElement,
                );
                items[
                  e.key === "Home"
                    ? 0
                    : e.key === "End"
                      ? items.length - 1
                      : (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) %
                        items.length
                ]?.focus();
              }
            }}
          >
            <strong>{menu.pick?.item.label ?? "Model view"}</strong>
            {menu.pick && !menu.pick.item.id.startsWith("view:") && (
              <button
                role="menuitem"
                disabled={busy || selecting || attaching}
                onClick={() => void referencePick(menu.pick!)}
              >
                Reference this {menu.pick.kind}
              </button>
            )}
            <button
              role="menuitem"
              disabled={busy || selecting || attaching || sketching}
              onClick={() => annotate(menu.pick)}
            >
              {menu.pick
                ? "Draw instructions for this " + menu.pick.kind
                : "Annotate this view"}
            </button>
            {menu.pick?.kind === "face" && (
              <>
                <button
                  role="menuitem"
                  disabled={!menu.pick.item.frame}
                  onClick={() => {
                    const frame = (menu.pick?.item as ViewFace).frame!;
                    runtime.current?.controls.target.copy(v3(frame.origin));
                    runtime.current?.orient(v3(frame.normal), v3(frame.v));
                    setMenu(undefined);
                  }}
                >
                  Look normal to face
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    const rt = runtime.current,
                      picked = menu.pick;
                    if (rt && picked?.kind === "face") {
                      const box = new THREE.Box3().setFromBufferAttribute(
                        new THREE.Float32BufferAttribute(
                          picked.item.positions,
                          3,
                        ),
                      );
                      const center = box.getCenter(new THREE.Vector3()),
                        radius = Math.max(
                          box.getSize(new THREE.Vector3()).length() / 2,
                          0.01,
                        );
                      const distance =
                        (radius /
                          Math.sin(
                            THREE.MathUtils.degToRad(rt.camera.fov / 2),
                          )) *
                        Math.max(1, 1 / rt.camera.aspect) *
                        1.12;
                      const normal = picked.item.frame
                        ? v3(picked.item.frame.normal)
                        : rt.camera.position
                            .clone()
                            .sub(rt.controls.target)
                            .normalize();
                      rt.controls.target.copy(center);
                      rt.camera.position
                        .copy(center)
                        .addScaledVector(normal, distance);
                      if (picked.item.frame)
                        rt.camera.up.copy(v3(picked.item.frame.v));
                      rt.controls.update();
                      rt.render();
                    }
                    setMenu(undefined);
                  }}
                >
                  Zoom to face
                </button>
                <button
                  role="menuitem"
                  disabled={
                    busy ||
                    selecting ||
                    !editable ||
                    !canSketch ||
                    !menu.pick.item.frame ||
                    bodyCount !== 1
                  }
                  onClick={beginSketch}
                >
                  Sketch on this face
                </button>
                {(!editable ||
                  !canSketch ||
                  !menu.pick.item.frame ||
                  bodyCount !== 1) && (
                  <small>
                    {!menu.pick.item.frame
                      ? "Curved face: use visual instructions."
                      : !editable
                        ? "Native edits require an editable project copy."
                        : bodyCount !== 1
                          ? "Face sketches currently require one solid body."
                          : "Native face sketches are unavailable in this connection."}
                  </small>
                )}
              </>
            )}
            <button
              role="menuitem"
              onClick={() => {
                runtime.current?.fit();
                setMenu(undefined);
              }}
            >
              Fit model
            </button>
            <button
              role="menuitem"
              disabled={busy || selecting}
              onClick={() => {
                setMenu(undefined);
                void pick(undefined);
              }}
            >
              Clear selection
            </button>
          </div>,
          document.body,
        )}
      {capture && (
        <ModelMarkupEditor
          capture={capture}
          save={saveMarkup}
          close={() => setCapture(undefined)}
          attached={attached}
        />
      )}
    </section>
  );
}
