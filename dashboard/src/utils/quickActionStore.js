let pendingAction = null;

export function setPendingQuickAction(actionId) {
  pendingAction = actionId;
}

export function consumePendingQuickAction(expectedActionId) {
  if (pendingAction === expectedActionId) {
    pendingAction = null;
    return true;
  }
  return false;
}
