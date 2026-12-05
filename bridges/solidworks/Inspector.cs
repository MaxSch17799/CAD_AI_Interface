// Calls remain on the hosting Windows PowerShell STA thread. No dynamic COM dispatch.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using SolidWorks.Interop.sldworks;

namespace CADCopilot {
    public sealed class SolidworksInspector {
        private readonly ISldWorks app;
        private readonly int pid;
        private readonly long started;
        private readonly string session;
        private readonly Dictionary<long, Entry> documents = new Dictionary<long, Entry>();
        private sealed class Entry {
            public string Id = "swdoc:" + Guid.NewGuid().ToString("N");
            public IModelDoc2 Model;
        }
        private static Dictionary<string, object> Map(params object[] pairs) {
            var value = new Dictionary<string, object>();
            for (int i = 0; i < pairs.Length; i += 2) value[(string)pairs[i]] = pairs[i + 1];
            return value;
        }
        public SolidworksInspector(int processId) {
            pid = processId;
            started = Process.GetProcessById(pid).StartTime.ToUniversalTime().Ticks;
            app = (ISldWorks)Marshal.GetActiveObject("SldWorks.Application");
            if (app.GetProcessID() != pid) throw new InvalidOperationException("The COM object belongs to a different SOLIDWORKS process.");
            session = "solidworks:" + pid + ":" + Guid.NewGuid().ToString("N");
        }
        public bool IsAlive() {
            try {
                var processes = Process.GetProcessesByName("SLDWORKS");
                try {
                    return processes.Length == 1 && processes[0].Id == pid &&
                        processes[0].StartTime.ToUniversalTime().Ticks == started && app.GetProcessID() == pid;
                } finally { foreach (var process in processes) process.Dispose(); }
            } catch { return false; }
        }
        private List<object> Refresh() {
            if (!IsAlive()) throw new InvalidOperationException("SOLIDWORKS process changed or multiple instances are running. Check connections.");
            var found = new HashSet<long>();
            var list = new List<object>();
            var models = app.GetDocuments() as object[] ?? new object[0];
            if (models.Length > 500) throw new InvalidOperationException("Too many open documents for inspection.");
            foreach (object value in models) {
                var model = (IModelDoc2)value;
                IntPtr identity = Marshal.GetIUnknownForObject(model);
                long key;
                try { key = identity.ToInt64(); } finally { Marshal.Release(identity); }
                Entry entry;
                if (!documents.TryGetValue(key, out entry)) {
                    entry = new Entry { Model = model };
                    documents[key] = entry;
                }
                found.Add(key);
                list.Add(Map("id", entry.Id, "name", model.GetTitle(), "path", model.GetPathName(), "modified", model.GetSaveFlag()));
            }
            var removed = new List<long>();
            foreach (long key in documents.Keys) if (!found.Contains(key)) removed.Add(key);
            foreach (long key in removed) documents.Remove(key);
            return list;
        }
        public object Snapshot() {
            var list = Refresh();
            return Map("id", session, "program", "solidworks", "label", "SOLIDWORKS",
                "installed", true, "running", true, "connected", true, "ready", true,
                "version", app.RevisionNumber(), "documents", list,
                "capabilities", new string[] { "list_documents", "get_model_state", "get_selection" },
                "detail", "Typed API connected. Document, feature, body and selection inspection available. Modelling is not enabled; Maker compatibility unverified.");
        }
        public object Execute(string operation, string sessionId, string documentId) {
            if (sessionId != session) throw new InvalidOperationException("The bound SOLIDWORKS bridge session changed. Check connections and select the document again.");
            var list = Refresh();
            if (operation == "list_documents") return Map("ok", true, "data", Map("documents", list));
            IModelDoc2 model = null;
            foreach (Entry entry in documents.Values) if (entry.Id == documentId) model = entry.Model;
            if (model == null) throw new InvalidOperationException("The bound document is closed or belongs to a different bridge session.");
            object data;
            if (operation == "get_model_state") data = Inspect(model, documentId);
            else if (operation == "get_selection") data = Selection(model, documentId);
            else throw new InvalidOperationException("SOLIDWORKS operation is not supported by this read-only connector.");
            return Map("ok", true, "data", data);
        }
        private object Inspect(IModelDoc2 model, string id) {
            var features = new List<object>();
            var feature = model.FirstFeature() as IFeature;
            int index = 0;
            while (feature != null && index < 2000) {
                bool warning;
                int error = feature.GetErrorCode2(out warning);
                features.Add(Map("id", "feature:" + index, "name", feature.Name,
                    "type", feature.GetTypeName2(), "errorCode", error, "warning", warning));
                feature = feature.GetNextFeature() as IFeature;
                index++;
            }
            var bodies = new List<object>();
            double totalVolume = 0;
            if (model.GetType() == 1) {
                var part = (IPartDoc)model;
                var native = part.GetBodies2(0, false) as object[] ?? new object[0];
                if (native.Length > 2000) throw new InvalidOperationException("Too many bodies for inspection.");
                foreach (object value in native) {
                    var body = (IBody2)value;
                    var box = body.GetBodyBox() as double[];
                    var properties = body.GetMassProperties(1.0) as double[];
                    if (properties == null || properties.Length < 4) throw new InvalidOperationException("Native solid body volume is unavailable.");
                    totalVolume += properties[3] * 1e9;
                    double[] bounds = null;
                    if (box != null) {
                        bounds = new double[box.Length];
                        for (int i = 0; i < box.Length; i++) bounds[i] = box[i] * 1000.0;
                    }
                    bodies.Add(Map("name", body.Name, "boundsMm", bounds, "boundsApproximate", true,
                        "volumeMm3", properties == null || properties.Length < 4 ? (object)null : properties[3] * 1e9));
                }
            }
            var configuration = model.ConfigurationManager.ActiveConfiguration;
            return Map("documentId", id, "name", model.GetTitle(), "path", model.GetPathName(),
                "documentType", model.GetType(), "modified", model.GetSaveFlag(), "features", features,
                "featuresTruncated", feature != null, "solidBodies", model.GetType() == 1 ? (object)bodies : null,
                "bodyMeasurementsSupported", model.GetType() == 1,
                "totalSolidVolumeMm3", model.GetType() == 1 ? (object)totalVolume : null,
                "configuration", configuration == null ? null : configuration.Name,
                "measurementScope", "All part solid bodies including hidden bodies, in document coordinates. Assembly/drawing body measurements unsupported.",
                "units", "mm / mm^3", "validation", Map("checks", new object[] {
                    Map("requirement", "Structural strength", "status", "not_evaluated", "method", "No analysis was run."),
                    Map("requirement", "Reference mounting plate geometry", "status", "not_supported", "method", "Inspection does not establish dimensional or solid validity acceptance.")
                }));
        }
        private object Selection(IModelDoc2 model, string id) {
            var manager = (ISelectionMgr)model.SelectionManager;
            int count = manager.GetSelectedObjectCount2(-1);
            if (count > 2000) throw new InvalidOperationException("Too many selected objects.");
            var items = new List<object>();
            for (int i = 1; i <= count; i++) {
                object selected = manager.GetSelectedObject6(i, -1);
                byte[] persistent = null;
                try { if (selected != null) persistent = model.Extension.GetPersistReference3(selected) as byte[]; }
                catch (COMException) { /* Some native selection types have no persistent reference. */ }
                items.Add(Map("index", i, "type", manager.GetSelectedObjectType3(i, -1),
                    "mark", manager.GetSelectedObjectMark(i), "persistentReferenceAvailable", persistent != null,
                    "persistentReference", persistent == null ? null : Convert.ToBase64String(persistent)));
            }
            return Map("documentId", id, "selection", items);
        }
    }
}
