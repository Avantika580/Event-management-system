def test_add_seats(cinema):
    c = cinema
    path = f"/api/events/{c.event}/add-seats"
    assert c.client.post(path,headers=c.customer,json={"seats":2}).status_code == 403
    for value in (0,-1,0.5,True):
        assert c.client.post(path,headers=c.admin,json={"seats":value}).status_code == 422
    response = c.client.post(path,headers=c.admin,json={"seats":3})
    assert response.status_code == 200
    assert c.db.execute("SELECT seats_available FROM events WHERE id=%s",(c.event,)).fetchone() == (8,)
