from django.db import transaction
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from devices.models import Child
from devices.services import sync_child_devices

from .models import AppRule, DomainRule, ExtraTimeGrant, Policy, Schedule, ScreenTimeLimit


@receiver(post_save, sender=Child)
def create_policy(sender, instance, created, **kwargs):
    if created:
        Policy.objects.get_or_create(child=instance)


def _rules_changed(sender, instance, **kwargs):
    child_id = instance.child_id

    def run():
        child = Child.objects.filter(pk=child_id).first()
        if child:
            sync_child_devices(child)

    transaction.on_commit(run)


for model in (Policy, AppRule, DomainRule, ScreenTimeLimit, Schedule, ExtraTimeGrant):
    post_save.connect(_rules_changed, sender=model, dispatch_uid=f"sync_{model.__name__}_save")
    post_delete.connect(_rules_changed, sender=model, dispatch_uid=f"sync_{model.__name__}_delete")
