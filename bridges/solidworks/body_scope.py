"""Explicit native-body selection. Never choose a different solid as fallback."""
def choose_body(bodies, name, require):
    require(bool(bodies), 'NO_SOLID_GEOMETRY', 'The part has no solid bodies.')
    if name is None:
        require(len(bodies)==1, 'BODY_SCOPE_REQUIRED', 'This part has multiple solid bodies. Inspect kind=bodies and specify the exact bodyName for this feature.')
        return bodies[0]
    matches=[body for body in bodies if str(body.Name)==name]
    require(len(matches)==1, 'BODY_NOT_FOUND', 'The exact named solid body is unavailable or ambiguous. Inspect the current body inventory before revising this stage.')
    return matches[0]
