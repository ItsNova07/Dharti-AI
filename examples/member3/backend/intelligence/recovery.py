from .scheduler import ID, Queue, propose


class Breakdown(Queue):
    failed_machine_id: ID


def recover(request: Breakdown):
    return propose(request, failed=request.failed_machine_id)
