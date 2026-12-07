"""Revision/configuration guards shared by stage reads and writes. No COM imports."""
def revision(model):
    configuration = model.ConfigurationManager.ActiveConfiguration
    return int(model.GetUpdateStamp()), configuration.Name if configuration else None

def guard_revision(model, request, require):
    stamp, configuration = revision(model)
    require(request.get('expectedUpdateStamp') is None or request['expectedUpdateStamp'] == stamp,
            'PLAN_STALE', 'The model changed after review. Request a revised plan before applying it.')
    require(request.get('expectedConfiguration') is None or request['expectedConfiguration'] == configuration,
            'PLAN_STALE', 'The native configuration changed after review. Request a revised plan before applying it.')
