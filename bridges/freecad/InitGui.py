"""Autostart installed local CAD Copilot bridge, after the FreeCAD GUI is ready."""
import sys
from pathlib import Path
from PySide import QtCore
import FreeCAD

_directory = str(Path(__file__).resolve().parent)
if _directory not in sys.path:
    sys.path.insert(0, _directory)


def _start_cad_copilot():
    try:
        import cad_copilot_bridge
        cad_copilot_bridge.start()
        FreeCAD.Console.PrintMessage('CAD Copilot authenticated local bridge started.\n')
    except Exception as exc:
        FreeCAD.Console.PrintError('CAD Copilot bridge: ' + str(exc) + '\n')


QtCore.QTimer.singleShot(2000, _start_cad_copilot)


# FreeCAD's addon manager expects declared workbenches to register a class.
class CADCopilotWorkbench(Workbench):
    MenuText = 'CAD Copilot'
    ToolTip = 'Authenticated local bridge for the standalone CAD Copilot application'
    def Initialize(self):
        pass
    def GetClassName(self):
        return 'Gui::PythonWorkbench'


import FreeCADGui
FreeCADGui.addWorkbench(CADCopilotWorkbench())
