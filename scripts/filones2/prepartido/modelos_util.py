import numpy as np
def fit_logit(M, y, pen=None, it=30):
    """logística por Newton con penalización ridge por coeficiente (pen: vector)"""
    w = np.zeros(M.shape[1]); P = np.diag(pen if pen is not None else np.zeros(M.shape[1])) + 1e-6 * np.eye(M.shape[1])
    for _ in range(it):
        p = 1 / (1 + np.exp(-(M @ w)))
        g = M.T @ (p - y) + P @ w
        H = (M * (p * (1 - p))[:, None]).T @ M + P
        step = np.linalg.solve(H, g); w -= step
        if np.abs(step).max() < 1e-8: break
    return w
