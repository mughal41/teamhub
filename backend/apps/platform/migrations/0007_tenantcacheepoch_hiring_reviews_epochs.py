# Generated cleanly for Phase 4 cache epochs

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("platform", "0006_tenantcacheepoch_collab_epoch_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="tenantcacheepoch",
            name="hiring_epoch",
            field=models.BigIntegerField(default=1),
        ),
        migrations.AddField(
            model_name="tenantcacheepoch",
            name="reviews_epoch",
            field=models.BigIntegerField(default=1),
        ),
    ]
