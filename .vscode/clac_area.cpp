#include <iostream>
using namespace std;
class area {
    public :
    int rectangle_area(int l,int b){
        return l*b;
    }
    float circle_area(float r){
        return 3.14*r*r;
    }
    int square_area(int a){
        return a*a;
     }

    

};
int main (){
    area obj;
    cout<<"area of rectangle:"<<obj.rectangle_area(88,99)<<endl;
    cout<<"area of circle:"<<obj.circle_area(7)<<endl;
    cout<<"area of square"<<obj.square_area(4)<<endl;
    return 0;

}