ALLOWED_STATUS_TRANSITIONS = {
    "needs_review": {"changes_requested", "approved", "closed"},
    "changes_requested": {"needs_review", "approved", "closed"},
    "approved": {"needs_review", "changes_requested", "closed"},
    "closed": {"needs_review"},
}


def evaluate_merge_gate(threads):
    blockers = [t for t in threads if t.get("is_blocker") and t.get("status") != "resolved"]
    return {
        "can_approve": not blockers,
        "open_blockers": len(blockers),
        "blocking_thread_ids": [t["id"] for t in blockers],
        "open_threads": sum(t.get("status") == "open" for t in threads),
        "outdated_count": sum(t.get("status") == "outdated" for t in threads),
    }


def validate_room_transition(current_status, target_status, threads):
    gate = evaluate_merge_gate(threads)
    if target_status not in ALLOWED_STATUS_TRANSITIONS:
        return False, "Unknown status", gate
    if target_status == "approved" and not gate["can_approve"]:
        return False, "Unresolved blocker threads", gate
    if (target_status != current_status
            and target_status not in ALLOWED_STATUS_TRANSITIONS.get(current_status, ())):
        return False, f"Cannot move from {current_status} to {target_status}", gate
    return True, None, gate


def can_control_workspace(room, actor_id, action):
    if actor_id is None:
        return False
    driver = room.get("driver_id")
    if action == "claim":
        return driver is None
    if action == "takeover":
        return driver is not None and driver != actor_id
    if action == "release":
        return driver == actor_id
    return False
