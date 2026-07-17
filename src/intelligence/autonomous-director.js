const SAFE_ACTIONS = new Set([
  'QUERY_BIBLE',
  'ANALYZE_REPOSITORY',
  'SEARCH_KNOWLEDGE',
  'RUN_TESTS',
  'CREATE_BRANCH',
  'CREATE_COMMIT',
  'OPEN_PULL_REQUEST',
  'UPDATE_BIBLE',
  'GENERATE_REPORT',
  'PREPARE_SOCIAL_DRAFT'
]);

const HUMAN_APPROVAL_ACTIONS = new Set([
  'MERGE_PULL_REQUEST',
  'DEPLOY_PRODUCTION',
  'PUBLISH_X',
  'PUBLISH_TELEGRAM',
  'APPROVE_PICK'
]);

const FORBIDDEN_ACTIONS = new Set([
  'PLACE_BET',
  'EXECUTE_PAYMENT',
  'AUTO_APPROVE_PICK',
  'BYPASS_BET365',
  'BYPASS_COMMITTEE',
  'DELETE_AUDIT_LOG'
]);

function text(value) {
  return String(value ?? '').trim();
}

function normalizeRole(value) {
  return text(value).toUpperCase() || 'EMPLOYEE';
}

function normalizeAction(action = {}, index = 0) {
  return {
    id: text(action.id) || `action-${index + 1}`,
    type: text(action.type).toUpperCase(),
    description: text(action.description),
    tool: text(action.tool) || null,
    args: action.args && typeof action.args === 'object' ? action.args : {},
    dependsOn: Array.isArray(action.dependsOn) ? action.dependsOn.map(text).filter(Boolean) : [],
    writesProduction: action.writesProduction === true,
    externalEffect: action.externalEffect === true
  };
}

export function classifyAction(action = {}) {
  const normalized = normalizeAction(action);
  if (FORBIDDEN_ACTIONS.has(normalized.type)) return 'FORBIDDEN';
  if (HUMAN_APPROVAL_ACTIONS.has(normalized.type)) return 'HUMAN_APPROVAL_REQUIRED';
  if (SAFE_ACTIONS.has(normalized.type)) return 'SAFE_AUTONOMOUS';
  return 'UNKNOWN';
}

export function validateDirectorRequest(input = {}) {
  const blockers = [];
  const requestedBy = text(input.requestedBy);
  const role = normalizeRole(input.role);
  const objective = text(input.objective);
  const actions = (Array.isArray(input.actions) ? input.actions : []).map(normalizeAction);

  if (!requestedBy) blockers.push('REQUESTER_REQUIRED');
  if (!objective) blockers.push('OBJECTIVE_REQUIRED');
  if (actions.length === 0) blockers.push('ACTIONS_REQUIRED');

  const ids = new Set();
  for (const action of actions) {
    if (!action.type) blockers.push(`${action.id}:ACTION_TYPE_REQUIRED`);
    if (ids.has(action.id)) blockers.push(`${action.id}:DUPLICATE_ACTION_ID`);
    ids.add(action.id);

    const classification = classifyAction(action);
    if (classification === 'FORBIDDEN') blockers.push(`${action.id}:FORBIDDEN_ACTION`);
    if (classification === 'UNKNOWN') blockers.push(`${action.id}:UNKNOWN_ACTION`);
    if ((action.externalEffect || action.writesProduction) && classification === 'SAFE_AUTONOMOUS') {
      blockers.push(`${action.id}:MISCLASSIFIED_EXTERNAL_EFFECT`);
    }
  }

  for (const action of actions) {
    for (const dependency of action.dependsOn) {
      if (!ids.has(dependency)) blockers.push(`${action.id}:UNKNOWN_DEPENDENCY:${dependency}`);
    }
  }

  return {
    ok: blockers.length === 0,
    blockers,
    request: {
      requestedBy,
      role,
      objective,
      actions,
      requestId: text(input.requestId) || null
    }
  };
}

export function buildExecutionPlan(input = {}) {
  const validation = validateDirectorRequest(input);
  if (!validation.ok) {
    return {
      ok: false,
      state: 'DIRECTOR_REQUEST_BLOCKED',
      blockers: validation.blockers,
      plan: []
    };
  }

  const plan = validation.request.actions.map((action) => {
    const classification = classifyAction(action);
    return {
      ...action,
      classification,
      executableNow: classification === 'SAFE_AUTONOMOUS',
      approvalRequired: classification === 'HUMAN_APPROVAL_REQUIRED',
      approvalState: classification === 'HUMAN_APPROVAL_REQUIRED' ? 'PENDING_HUMAN_APPROVAL' : 'NOT_REQUIRED'
    };
  });

  return {
    ok: true,
    state: plan.some((step) => step.approvalRequired)
      ? 'DIRECTOR_PLAN_PARTIALLY_EXECUTABLE'
      : 'DIRECTOR_PLAN_EXECUTABLE',
    requestedBy: validation.request.requestedBy,
    role: validation.request.role,
    objective: validation.request.objective,
    plan,
    safety: {
      betsDisabled: true,
      paymentsDisabled: true,
      automaticPickApprovalDisabled: true,
      bet365Mandatory: true,
      committeeVetoesMandatory: true,
      humanReviewRequiredForPublication: true
    }
  };
}

export async function executeDirectorPlan(planResult = {}, tools = {}) {
  if (!planResult?.ok || !Array.isArray(planResult.plan)) {
    return {
      ok: false,
      state: 'DIRECTOR_EXECUTION_BLOCKED',
      blockers: ['VALID_PLAN_REQUIRED'],
      results: []
    };
  }

  const completed = new Set();
  const results = [];

  for (const step of planResult.plan) {
    if (step.approvalRequired) {
      results.push({ id: step.id, state: 'WAITING_HUMAN_APPROVAL', executed: false });
      continue;
    }

    const dependencyBlocked = step.dependsOn.some((id) => !completed.has(id));
    if (dependencyBlocked) {
      results.push({ id: step.id, state: 'DEPENDENCY_BLOCKED', executed: false });
      continue;
    }

    const tool = tools[step.type] || (step.tool ? tools[step.tool] : null);
    if (typeof tool !== 'function') {
      results.push({ id: step.id, state: 'TOOL_UNAVAILABLE', executed: false });
      continue;
    }

    try {
      const output = await tool(step.args, step);
      completed.add(step.id);
      results.push({ id: step.id, state: 'EXECUTED', executed: true, output });
    } catch (error) {
      results.push({
        id: step.id,
        state: 'EXECUTION_FAILED',
        executed: false,
        error: text(error?.message || error)
      });
    }
  }

  return {
    ok: results.every((result) => !['EXECUTION_FAILED', 'DEPENDENCY_BLOCKED'].includes(result.state)),
    state: 'DIRECTOR_EXECUTION_COMPLETE',
    results,
    externalEffectsExecuted: false
  };
}

export default { classifyAction, validateDirectorRequest, buildExecutionPlan, executeDirectorPlan };
