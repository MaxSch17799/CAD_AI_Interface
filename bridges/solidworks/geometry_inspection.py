"""Bounded native reads using the pinned session's geometry/units routines.

No vendor edits, active-document selection, rebuild or geometry mutations.
Pagination binds to the document update stamp and configuration. It does not
turn positional geometry indices into durable editing references.
"""


class InspectionError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def dimension_events(session):
    seen = set()
    for feature_index, feature in enumerate(session._iter_features()):
        if feature_index >= 5000:
            raise InspectionError('INSPECTION_LIMIT', 'Dimension inspection exceeds 5000 features. Use model details or a selected feature.')
        yield 'feature', feature_index
        for row in session._dimension_entries(feature):
            if row['name'] not in seen:
                seen.add(row['name'])
                yield 'row', row


def inspect_geometry(session, args, cancelled=lambda: False, progress=lambda message: None, dimension_cache=None, cache_key='model'):
    kind, offset, limit = args.get('kind'), args.get('offset', 0), args.get('limit', 10)
    if set(args) - {'kind', 'offset', 'limit', 'feature', 'updateStamp', 'configuration','bodyName'}:
        raise InspectionError('INVALID_ARGUMENTS', 'Unknown geometry inspection parameter.')
    if args.get('updateStamp') is not None and (type(args['updateStamp']) is not int or args['updateStamp'] < 0):
        raise InspectionError('INVALID_ARGUMENTS', 'The update stamp must be a nonnegative integer.')
    if args.get('configuration') is not None and (not isinstance(args['configuration'], str) or not 1 <= len(args['configuration']) <= 200):
        raise InspectionError('INVALID_ARGUMENTS', 'Use the returned native configuration name.')
    if args.get('bodyName') is not None and (not isinstance(args['bodyName'],str) or not 1<=len(args['bodyName'])<=200 or kind not in ('faces','edges')):
        raise InspectionError('INVALID_ARGUMENTS','bodyName applies only to face/edge pages.')
    if (kind not in ('faces', 'edges', 'dimensions', 'mass','bodies') or
            type(offset) is not int or not 0 <= offset <= 10000 or
            type(limit) is not int or not 1 <= limit <= 100):
        raise InspectionError('INVALID_ARGUMENTS', 'Use a bounded geometry page (offset 0–10000, limit 1–100).')
    if offset and (type(args.get('updateStamp')) is not int or not args.get('configuration')):
        raise InspectionError('INVALID_ARGUMENTS', 'Continuation pages need their updateStamp and configuration.')
    if args.get('feature') and kind != 'edges' or kind == 'mass' and offset:
        raise InspectionError('INVALID_ARGUMENTS', 'Feature filters apply to edges; mass is not paginated.')

    def check_cancelled():
        if cancelled():
            raise InspectionError('CANCELLED', 'Geometry inspection cancelled; no model changes were made.')

    # Match the vendor's read-only decorator without changing its pinned source.
    session._reading += 1
    try:
        session._require_part()
        model = session._model

        def revision():
            config = model.ConfigurationManager.ActiveConfiguration
            return int(model.GetUpdateStamp()), config.Name if config is not None else ''

        stamp, configuration = revision()
        if ((args.get('updateStamp') is not None and args['updateStamp'] != stamp) or
                (args.get('configuration') is not None and args['configuration'] != configuration)):
            raise InspectionError('STALE_INSPECTION', 'The model/configuration changed. Read the first page again.')
        check_cancelled()
        progress('Reading native ' + kind + ' (page starting at ' + str(offset) + ')…')
        metadata = dict(updateStamp=stamp, configuration=configuration, readOnly=True)
        if kind == 'mass':
            value = session.get_mass_properties()
        else:
            total = None
            if kind=='bodies':
                inventory=session._body_inventory()
                if len(inventory)>100:raise InspectionError('INSPECTION_LIMIT','Body inventory exceeds 100 solids.')
                total=len(inventory)
                rows=[]
                for i,body in enumerate(inventory):
                    if offset<=i<offset+limit:
                        check_cancelled();properties=body.GetMassProperties(1.0)
                        rows.append(dict(index=i,bodyName=str(body.Name),volumeMm3=float(properties[3])*1e9,centroidMm=[float(v)*1000 for v in properties[:3]]))
                has_more=offset+len(rows)<total
            elif kind in ('faces', 'edges'):
                body = session._scoped_body(args['bodyName']) if args.get('bodyName') else session._solid_body()
                metadata['bodyName'] = str(body.Name)
                entities = list(session._body_faces(body) if kind == 'faces' else body.GetEdges() or ())
                chosen = list(range(len(entities)))
                if args.get('feature'):
                    # Preserve whole-body indices even when the page is filtered.
                    wanted = set(session._persist_refs(session._feature_edges(args['feature'])))
                    chosen = [i for i, ref in enumerate(session._persist_refs(entities)) if ref in wanted]
                total = len(chosen)
                selected = chosen[offset:offset + limit]
                rows = []
                for index in selected:
                    check_cancelled()
                    row = session._face_entry(index, entities[index]) if kind == 'faces' else session._edge_entry(index, entities[index])
                    row.pop('start_mm', None)
                    rows.append(row)
                    if len(rows) % 10 == 0:
                        progress('Read ' + str(len(rows)) + ' native ' + kind + ' on this page…')
                has_more = offset + len(rows) < total
            else:
                cache = dimension_cache if dimension_cache is not None else {}
                key = (cache_key, stamp, configuration)
                # Keep at most eight native revision cursors. No disk persistence
                # or use after a new document lifetime/configuration/rebuild.
                for old in list(cache):
                    if old[0] == cache_key and old != key:
                        del cache[old]
                if key not in cache:
                    if len(cache) >= 8:
                        del cache[next(iter(cache))]
                    cache[key] = dict(rows=[], events=dimension_events(session), done=False)
                cursor = cache[key]
                while len(cursor['rows']) < offset + limit + 1 and not cursor['done']:
                    check_cancelled()
                    try:
                        event, value = next(cursor['events'])
                    except StopIteration:
                        cursor['done'] = True
                        break
                    except Exception:
                        del cache[key]
                        raise
                    if event == 'feature':
                        if value % 10 == 0:
                            progress('Reading dimensions; visited ' + str(value + 1) + ' native features…')
                    else:
                        if len(cursor['rows']) >= 10101:
                            del cache[key]
                            raise InspectionError('INSPECTION_LIMIT', 'Dimension inventory exceeds the supported 10101 rows.')
                        cursor['rows'].append(value)
                rows = cursor['rows'][offset:offset + limit]
                has_more = len(cursor['rows']) > offset + len(rows)
                if cursor['done']:
                    total = len(cursor['rows'])
            value = dict(count=len(rows), offset=offset, limit=limit, hasMore=has_more, **{kind: rows})
            if total is not None:
                value['totalCount'] = total
            if has_more:
                value['nextOffset'] = offset + len(rows)
        check_cancelled()
        if revision() != (stamp, configuration):
            if dimension_cache is not None:
                dimension_cache.pop((cache_key, stamp, configuration), None)
            raise InspectionError('STALE_INSPECTION', 'The model changed during inspection. Read the first page again.')
        return dict(value, **metadata)
    finally:
        session._reading -= 1
