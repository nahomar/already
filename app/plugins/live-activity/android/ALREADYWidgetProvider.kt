package ai.already.app

// ALREADY Android Home-Screen Widget Provider.
//
// Renders a compact status widget showing:
//   - Gradient "A" logo
//   - Next action title + time remaining
//   - Pending approval count badge
//
// Updated from the main app via AppWidgetManager.updateAppWidget.
// The JS bridge (ALREADYWidgetBridge) reaches into this provider to push state.

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

class ALREADYWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (id in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.already_widget)
            val state = WidgetState.load(context)

            views.setTextViewText(R.id.widget_next_action, state.nextActionTitle)
            views.setTextViewText(R.id.widget_icon, state.nextActionIcon)
            views.setTextViewText(R.id.widget_time, state.nextActionTimeRemaining ?: "")
            views.setTextViewText(R.id.widget_badge, state.pendingApprovals.toString())
            views.setViewVisibility(
                R.id.widget_badge,
                if (state.pendingApprovals > 0) android.view.View.VISIBLE else android.view.View.GONE
            )

            // Tap → open app
            val openIntent = Intent(context, Class.forName("ai.already.app.MainActivity"))
            val pending = PendingIntent.getActivity(
                context, 0, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_root, pending)

            appWidgetManager.updateAppWidget(id, views)
        }
    }
}

data class WidgetState(
    val nextActionIcon: String,
    val nextActionTitle: String,
    val nextActionTimeRemaining: String?,
    val pendingApprovals: Int
) {
    companion object {
        private const val PREFS = "already_widget_prefs"

        fun load(context: Context): WidgetState {
            val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            return WidgetState(
                nextActionIcon = p.getString("icon", "✨") ?: "✨",
                nextActionTitle = p.getString("title", "Watching") ?: "Watching",
                nextActionTimeRemaining = p.getString("time", null),
                pendingApprovals = p.getInt("pending", 0)
            )
        }

        fun save(context: Context, state: WidgetState) {
            val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            p.edit()
                .putString("icon", state.nextActionIcon)
                .putString("title", state.nextActionTitle)
                .putString("time", state.nextActionTimeRemaining)
                .putInt("pending", state.pendingApprovals)
                .apply()

            // Trigger widget refresh
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(
                android.content.ComponentName(context, ALREADYWidgetProvider::class.java)
            )
            val intent = Intent(context, ALREADYWidgetProvider::class.java)
            intent.action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
            intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
            context.sendBroadcast(intent)
        }
    }
}
