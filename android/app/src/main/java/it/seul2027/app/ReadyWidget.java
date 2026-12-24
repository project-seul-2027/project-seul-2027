package it.seul2027.app;
import android.content.Context;
import android.widget.RemoteViews;

public class ReadyWidget extends TravelWidget {
    @Override protected int layout(){return R.layout.widget_ready;}
    @Override protected void bind(Context context,RemoteViews views,int id){
        ReadyLayout panel = new ReadyLayout(context, views, id);
        panel.draw();
        link(context, views, R.id.panel_root, panel.finished ? "recap" : "today", id);
        link(context, views, R.id.action_route, panel.primaryPage, id);
        link(context, views, R.id.action_home, "map&destination=" + android.net.Uri.encode(panel.home), id);
        link(context, views, R.id.action_group, "group", id);
    }
}
