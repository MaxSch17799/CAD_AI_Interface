using System;
using System.IO;
using System.Runtime.InteropServices;
using SolidWorks.Interop.sldworks;
using SolidWorks.Interop.swconst;
public static class SwScratch {
 public static string Run(string directory) {
  var app = (ISldWorks)Marshal.GetActiveObject("SldWorks.Application");
  string template = app.GetUserPreferenceStringValue((int)swUserPreferenceStringValue_e.swDefaultTemplatePart);
  if (!File.Exists(template)) throw new Exception("Configure a default SOLIDWORKS part template before running this test.");
  var model = (IModelDoc2)app.NewDocument(template, 0, 0, 0);
  if (model == null) throw new Exception("NewDocument failed.");
  model.SetTitle2("CAD Copilot synthetic API test " + Guid.NewGuid().ToString("N").Substring(0,8));
  var plane = model.FirstFeature() as IFeature;
  while (plane != null && plane.GetTypeName2() != "RefPlane") plane = plane.GetNextFeature() as IFeature;
  if (plane == null || !plane.Select2(false,0)) throw new Exception("No reference plane selected.");
  var sketches = (ISketchManager)model.SketchManager;
  sketches.InsertSketch(true);
  if (sketches.CreateCornerRectangle(0,0,0,0.1,0.08,0) == null) throw new Exception("Sketch rectangle failed.");

  sketches.InsertSketch(true);
  ((IFeature)model.FeatureByPositionReverse(0)).Select2(false,0);
  var features = (IFeatureManager)model.FeatureManager;
  var extrusion = (IFeature)features.FeatureExtrusion2(true,false,false,0,0,0.005,0,false,false,false,false,0,0,false,false,false,false,true,true,true,0,0,false);
  if (extrusion == null) throw new Exception("Native extrusion failed.");
  extrusion.Name = "CADCopilotSmokeBlock";
  if (!model.EditRebuild3()) throw new Exception("Rebuild failed.");
  var bodies = (object[])((IPartDoc)model).GetBodies2(0,false);
  if (bodies.Length != 1) throw new Exception("Expected one native solid.");
  double initial = ((double[])((IBody2)bodies[0]).GetMassProperties(1.0))[3] * 1e9;
  if (Math.Abs(initial-40000) > 0.001) throw new Exception("Initial native volume mismatch: " + initial);
  var depth = (IDimension)extrusion.Parameter("D1");
  if (depth == null) throw new Exception("No editable extrusion depth.");
  depth.SystemValue = 0.006;
  if (!model.EditRebuild3()) throw new Exception("Edited rebuild failed.");
  bodies = (object[])((IPartDoc)model).GetBodies2(0,false);
  double edited = ((double[])((IBody2)bodies[0]).GetMassProperties(1.0))[3] * 1e9;
  if (Math.Abs(edited-48000) > 0.001) throw new Exception("Edited native volume mismatch: " + edited);
  string path = Path.Combine(directory,"sw-synthetic-" + Guid.NewGuid().ToString("N") + ".SLDPRT");
  int errors = model.SaveAs3(path,0,(int)swSaveAsOptions_e.swSaveAsOptions_Silent);
  if (errors != 0 || !File.Exists(path)) throw new Exception("Native save failed: " + errors);
  return path;
 }
}



